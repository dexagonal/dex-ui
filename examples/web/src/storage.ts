let supported = true
const key = (name: string) => 'dex.signal.v1.' + name
export function load<T>(name: string, initial: T): T {
  try {
    const raw = localStorage.getItem(key(name))
    return raw ? (JSON.parse(raw) as T) : initial
  } catch {
    return initial
  }
}
export function save<T>(name: string, value: T) {
  try {
    localStorage.setItem(key(name), JSON.stringify(value))
    supported = true
  } catch {
    supported = false
  }
  return supported
}
export const persistent = () => supported
