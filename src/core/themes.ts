export const THEMES = [
  { id: 'sakura', name: '樱花之梦', english: 'Sakura Dream', color: '#ffc2db', dot: '#f3a9cf' },
  { id: 'aurora', name: '极光之境', english: 'Aurora Night', color: '#bcf7ed', dot: '#70d9c9' },
  { id: 'starry', name: '星月夜', english: 'Starry Christmas', color: '#ffdf9c', dot: '#efbc6e' },
] as const

export type ThemeIndex = 0 | 1 | 2
export type ThemeId = typeof THEMES[number]['id']

export function themeIndex(id: ThemeId): ThemeIndex {
  return id === 'sakura' ? 0 : id === 'aurora' ? 1 : 2
}
