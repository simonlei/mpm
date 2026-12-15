export type FolderDropTrigger = 'confirm' | 'cancel' | 'close'

export interface MoveFolderPayload {
  from_path: string
  to_id: string
  merge: boolean
}

export interface FolderTrashPrompt {
  to: boolean
  header: string
  body: string
  button: string
}

export interface FolderTrashOutcome {
  message: string | null
  clearPath: boolean
}

export function folderDropPlan(trigger: FolderDropTrigger): { merge: boolean } | null {
  if (trigger === 'confirm') return { merge: false }
  if (trigger === 'cancel') return { merge: true }
  return null
}

export function moveFolderPayload(
  fromPath: string,
  toId: number | string,
  merge: boolean,
): MoveFolderPayload {
  return {
    from_path: fromPath,
    to_id: String(toId),
    merge,
  }
}

export async function applyFolderDrop(
  trigger: FolderDropTrigger,
  fromPath: string,
  toId: number | string,
  request: (body: MoveFolderPayload) => Promise<unknown>,
): Promise<'moved' | 'merged' | 'dismissed'> {
  const plan = folderDropPlan(trigger)
  if (!plan) return 'dismissed'
  await request(moveFolderPayload(fromPath, toId, plan.merge))
  return plan.merge ? 'merged' : 'moved'
}

export function allowFolderDrop(args: {
  fromId: number
  toId: number
  fromPath: string
  toPath: string
  dropPosition: number
}): boolean {
  if (args.dropPosition !== 0) return false
  if (!Number.isFinite(args.fromId) || !Number.isFinite(args.toId)) return false
  if (args.fromId === args.toId) return false
  if (!args.fromPath || !args.toPath) return false
  if (args.toPath === args.fromPath) return false
  const prefix = args.fromPath.endsWith('/') ? args.fromPath : `${args.fromPath}/`
  if (args.toPath.startsWith(prefix)) return false
  return true
}

export function folderTrashPrompt(viewingTrashed: boolean): FolderTrashPrompt {
  if (viewingTrashed) {
    return {
      to: false,
      header: '确认恢复目录？',
      body: '将目录下所有照片恢复？',
      button: '恢复目录',
    }
  }
  return {
    to: true,
    header: '确认删除目录？',
    body: '将目录下所有照片移入回收站？',
    button: '删除目录',
  }
}

export function folderTrashOutcome(count: number): FolderTrashOutcome {
  if (count > 0) {
    return { message: `已处理照片${count}`, clearPath: true }
  }
  return { message: null, clearPath: false }
}

export async function applyFolderTrash(
  viewingTrashed: boolean,
  path: string,
  request: (body: { to: boolean; path: string }) => Promise<{ code: number; data: unknown }>,
): Promise<FolderTrashOutcome> {
  const prompt = folderTrashPrompt(viewingTrashed)
  const res = await request({ to: prompt.to, path })
  if (res.code !== 0) return { message: null, clearPath: false }
  const count = typeof res.data === 'number' ? res.data : Number(res.data)
  return folderTrashOutcome(Number.isFinite(count) ? count : 0)
}

export function toggledTrashed(trashed: boolean): boolean {
  return !trashed
}
