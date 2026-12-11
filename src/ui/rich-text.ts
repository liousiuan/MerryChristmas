import { html } from './dom'

export function richText(value: string) {
  return value.split(/\r?\n\r?\n/).map(block => {
    const title = block.match(/^(#{1,3})\s+([^\n]+)(?:\r?\n([\s\S]*))?$/)
    const inline = (text: string) => html(text)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/\r?\n/g, '<br>')
    if (title) return '<h' + (title[1].length + 2) + '>' + inline(title[2]) + '</h' +
      (title[1].length + 2) + '>' + (title[3] ? '<p>' + inline(title[3]) + '</p>' : '')
    return block.trim() ? '<p>' + inline(block) + '</p>' : ''
  }).join('')
}
