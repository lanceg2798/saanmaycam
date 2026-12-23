
import dotenv from 'dotenv'
import path from 'path'
import { readFile } from 'node:fs/promises'
import { fileTypeFromBuffer } from 'file-type'
import { pool } from './db'
import { supabase, EVIDENCE_BUCKET } from './supabase'

dotenv.config()

const uploadDirectory = path.resolve(process.cwd(), 'private_uploads')

type EvidenceRecord = {
  id: number
  submission_id: number
  storage_key: string
  mime_type: string
  file_size_bytes: string | number
}

async function main() {
  console.log('Starting evidence migration...\n')

  const result = await pool.query<EvidenceRecord>(`
    SELECT
      id,
      submission_id,
      storage_key,
      mime_type,
      file_size_bytes
    FROM submission_evidence
    ORDER BY id
  `)

  let uploaded = 0
  let skipped = 0
  let failed = 0

  for (const record of result.rows) {
    const key = record.storage_key

    console.log(`Checking evidence #${record.id}: ${key}`)

    try {
      if (!/^[0-9a-f-]+\.(jpg|png|pdf)$/i.test(key)) {
        throw new Error('Invalid storage key format.')
      }

      const filePath = path.join(uploadDirectory, key)

      let buffer: Buffer

      try {
        buffer = await readFile(filePath)
      } catch {
        // The file may already exist in Supabase.
        const { data, error } = await supabase.storage
          .from(EVIDENCE_BUCKET)
          .download(key)

        if (error || !data) {
          throw new Error(
            `Missing locally and in Supabase: ${error?.message || 'No file returned'}`
          )
        }

        const existingBuffer = Buffer.from(
          await data.arrayBuffer()
        )

        if (
          existingBuffer.length !== Number(record.file_size_bytes)
        ) {
          throw new Error('Existing Supabase file size mismatch.')
        }

        console.log('  Already in Supabase. Verified and skipped.')
        skipped++
        continue
      }

      if (buffer.length !== Number(record.file_size_bytes)) {
        throw new Error(
          `Local file size mismatch. Expected ${record.file_size_bytes}, got ${buffer.length}.`
        )
      }

      const detectedType = await fileTypeFromBuffer(buffer)

      if (!detectedType || detectedType.mime !== record.mime_type) {
        throw new Error(
          `File type mismatch. Expected ${record.mime_type}, got ${detectedType?.mime || 'unknown'}.`
        )
      }

      const { data: existing, error: listError } =
        await supabase.storage
          .from(EVIDENCE_BUCKET)
          .list('', {
            search: key,
            limit: 100,
          })

      if (listError) {
        throw new Error(`Supabase check failed: ${listError.message}`)
      }

      const alreadyExists = existing?.some(
        (item) => item.name === key
      )

      if (alreadyExists) {
        const { data, error } = await supabase.storage
          .from(EVIDENCE_BUCKET)
          .download(key)

        if (error || !data) {
          throw new Error(
            `Could not verify existing object: ${error?.message || 'No file returned'}`
          )
        }

        const cloudBuffer = Buffer.from(
          await data.arrayBuffer()
        )

        if (cloudBuffer.length !== buffer.length) {
          throw new Error('Existing Supabase file size mismatch.')
        }

        console.log('  Already in Supabase. Verified and skipped.')
        skipped++
        continue
      }

      const { error: uploadError } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .upload(key, buffer, {
          contentType: record.mime_type,
          upsert: false,
        })

      if (uploadError) {
        throw new Error(`Upload failed: ${uploadError.message}`)
      }

      const { data: uploadedFile, error: downloadError } =
        await supabase.storage
          .from(EVIDENCE_BUCKET)
          .download(key)

      if (downloadError || !uploadedFile) {
        throw new Error(
          `Upload verification failed: ${downloadError?.message || 'No file returned'}`
        )
      }

      const uploadedBuffer = Buffer.from(
        await uploadedFile.arrayBuffer()
      )

      if (uploadedBuffer.length !== buffer.length) {
        throw new Error('Uploaded file size verification failed.')
      }

      console.log('  Uploaded and verified successfully.')
      uploaded++
    } catch (error) {
      failed++

      console.error(
        `  FAILED: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  console.log('\n========== MIGRATION SUMMARY ==========')
  console.log(`Uploaded and verified: ${uploaded}`)
  console.log(`Already present:       ${skipped}`)
  console.log(`Failed:                ${failed}`)
  console.log(`Total records:         ${result.rows.length}`)
  console.log('=======================================\n')

  if (failed > 0) {
    process.exitCode = 1
  }
}

main()
  .catch((error) => {
    console.error('Migration stopped:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
