export function element<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const result = root.querySelector<T>(selector)
  if (!result) throw new Error(`缺少界面元素 ${selector}`)
  return result
}

export function html(text: string | number) {
  return String(text).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

export function optionalText(value: string, className: string, element = 'p') {
  return value.trim() ? `<${element} class="${className}">${html(value)}</${element}>` : ''
}
