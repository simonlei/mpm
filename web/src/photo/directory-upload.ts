import { defaultPhotoFilter, type PhotoFilterMemory } from './filter-memory.ts'

export const DIRECTORY_UPLOAD_CONCURRENCY = 10

export interface DirectoryUploadResult {
  uploaded: number
  failed: number
  skipped: number
  filter: PhotoFilterMemory | null
}

export function mediaFiles<T extends { type: string }>(files: ArrayLike<T>): T[] {
  const selected: T[] = []
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    if (file.type.startsWith('image') || file.type.startsWith('video')) {
      selected.push(file)
    }
  }
  return selected
}

// Go reads the uploaded file and lastModified. The directory path stays on the client.
export function appendPhotoUpload(formData: FormData, file: File) {
  formData.append('file', file, file.name)
  formData.append('lastModified', String(file.lastModified))
}

export async function uploadDirectoryFiles<T extends { type: string }>(
  files: ArrayLike<T>,
  upload: (file: T) => Promise<void>,
  concurrency = DIRECTORY_UPLOAD_CONCURRENCY,
): Promise<DirectoryUploadResult> {
  const selected = mediaFiles(files)
  let uploaded = 0
  let failed = 0

  await runPool(selected, concurrency, async (file) => {
    try {
      await upload(file)
      uploaded += 1
    } catch {
      failed += 1
    }
  })

  return {
    uploaded,
    failed,
    skipped: files.length - selected.length,
    filter: uploaded > 0 ? defaultPhotoFilter() : null,
  }
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return
  const limit = Math.min(Math.max(concurrency, 1), items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      await worker(items[index])
    }
  }))
}
