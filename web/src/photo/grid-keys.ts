export interface IndexSelection {
  selected: number[]
  lastSelectedIndex: number
}

export interface GridKeyOptions {
  shiftKey: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  columns: number
  textEntry: boolean
  detailOpen: boolean
}

export type GridKeyAction =
  | { type: 'move'; delta: number; shiftKey: boolean }
  | { type: 'open' }
  | { type: 'copy' }
  | { type: 'delete' }
  | { type: 'rotate' }
  | { type: 'close' }

export function selectIndex(
  selected: Iterable<number>,
  lastSelectedIndex: number,
  index: number,
  metaKey: boolean,
  shiftKey: boolean,
): IndexSelection {
  const next = new Set(selected)
  const last = lastSelectedIndex == null ? -1 : lastSelectedIndex
  if (shiftKey && last >= 0) {
    const start = Math.min(last, index)
    const end = Math.max(last, index)
    for (let i = start; i <= end; i += 1) next.add(i)
    return { selected: [...next].sort((a, b) => a - b), lastSelectedIndex: index }
  }
  if (metaKey) {
    if (next.has(index)) next.delete(index)
    else next.add(index)
    return { selected: [...next].sort((a, b) => a - b), lastSelectedIndex: index }
  }
  return { selected: [index], lastSelectedIndex: index }
}

export function moveIndex(lastSelectedIndex: number, delta: number, length: number): number {
  if (length <= 0) return -1
  let next = lastSelectedIndex + delta
  if (next < 0) next = 0
  if (next > length - 1) next = length - 1
  return next
}

export function isTextEntryTarget(
  target: { tagName?: string; isContentEditable?: boolean } | null,
): boolean {
  if (!target) return false
  const tag = target.tagName?.toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return target.isContentEditable === true
}

export function gridKeyAction(key: string, options: GridKeyOptions): GridKeyAction | null {
  if (options.textEntry) return null
  if (options.ctrlKey || options.metaKey || options.altKey) return null
  const columns = Math.max(1, options.columns)
  switch (key) {
    case 'ArrowLeft':
      return { type: 'move', delta: -1, shiftKey: options.shiftKey }
    case 'ArrowRight':
      return { type: 'move', delta: 1, shiftKey: options.shiftKey }
    case 'ArrowUp':
      return { type: 'move', delta: -columns, shiftKey: options.shiftKey }
    case 'ArrowDown':
      return { type: 'move', delta: columns, shiftKey: options.shiftKey }
    case 'Enter':
      return { type: 'open' }
    case 'c':
    case 'C':
      return { type: 'copy' }
    case 'd':
    case 'D':
      return { type: 'delete' }
    case 'r':
    case 'R':
      return { type: 'rotate' }
    case 'Escape':
      return options.detailOpen ? { type: 'close' } : null
    default:
      return null
  }
}

export function nextRotate(rotate: number): number {
  const current = Number.isFinite(rotate) ? rotate : 0
  return ((current % 360) + 360 + 90) % 360
}

export function thumbnailCopyPath(name: string): string {
  return `/cos/small/${name}`
}

export async function copyThumbnail(
  name: string,
  fetchImage: (url: string) => Promise<Blob>,
  writeClipboard: (blob: Blob) => Promise<void>,
): Promise<void> {
  const blob = await fetchImage(thumbnailCopyPath(name))
  await writeClipboard(blob)
}

export function jumpTarget(value: number, length: number): number | null {
  if (!Number.isInteger(value) || length <= 0) return null
  if (value < 0) return 0
  if (value > length - 1) return length - 1
  return value
}

export function canUseSelectionIndex(index: number, length: number): boolean {
  return Number.isInteger(index) && length > 0 && index >= 0 && index <= length - 1
}

export function indexesAfterRemoval(
  selected: readonly number[],
  removed: readonly number[],
  last: number,
  length: number,
): IndexSelection {
  const removedSet = new Set(removed.filter((index) => index >= 0 && index < length))
  const removedSorted = [...removedSet].sort((a, b) => a - b)
  const newLength = length - removedSorted.length
  if (newLength <= 0) return { selected: [], lastSelectedIndex: -1 }

  const mapIndex = (index: number) => {
    if (index < 0 || index >= length || removedSet.has(index)) return -1
    let before = 0
    for (const removedIndex of removedSorted) {
      if (removedIndex < index) before += 1
      else break
    }
    return index - before
  }

  const nextSelected: number[] = []
  for (const index of selected) {
    const mapped = mapIndex(index)
    if (mapped >= 0 && !nextSelected.includes(mapped)) nextSelected.push(mapped)
  }
  nextSelected.sort((a, b) => a - b)

  let nextLast = mapIndex(last)
  if (nextLast < 0) nextLast = Math.min(Math.max(last, 0), newLength - 1)
  if (nextLast > newLength - 1) nextLast = newLength - 1
  if (nextSelected.length === 0) nextSelected.push(nextLast)
  return { selected: nextSelected, lastSelectedIndex: nextLast }
}
