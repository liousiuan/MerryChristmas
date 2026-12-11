import gestureGuideUrl from '../../output/pdf/星愿手势操作指南.pdf?url&no-inline'
import { mediaUrl } from '../storage/config'
import type { Personal } from '../storage/config'
import { html, optionalText } from './dom'
import { richText } from './rich-text'
import { icon } from './icons'
import { closeButton, Panels } from './shell'

export function wishPanel(panel: Panels, config?: Personal) {
  const copy = config?.studio?.copy
  panel.show('wish', `<section class="panel-card ritual-card wish-card">
    ${closeButton}
    <span class="ritual-mark">${icon('wish', 27)}</span>
    <h2 tabindex="-1" id="panel-title">${html(copy?.wishTitle || '把愿望交给星空')}</h2>
    <p>闭上眼睛，许下属于你的圣诞愿望。</p>
    <form id="wish-form">
      <label for="wish-text" class="sr-only">写下愿望</label>
      <textarea id="wish-text" rows="2" maxlength="500" placeholder="${html(copy?.wishPrompt || '把愿望写在这里，也可以默默许愿。')}"></textarea>
      <button type="submit" class="primary-button" data-panel-action="release-wish">${icon('star', 16)} 放飞愿望</button>
    </form>
  </section>`)
}

export function giftPanel(panel: Panels, config: Personal, stage: 'sealed' | 'opening' | 'open') {
  const { gift } = config
  const copy = config.studio?.copy
  const letterFont = copy?.fontUrl ? 'StudioLetter, serif' : copy?.font === 'sans' ? 'system-ui, sans-serif'
    : copy?.font === 'hand' ? 'KaiTi, cursive' : copy?.font === 'serif' ? 'Songti SC, SimSun, serif' : 'inherit'
  const letter = copy && gift.letter
    ? `<div class="gift-letter studio-letter" data-letter-decoration="${copy.decoration}"
        style="font-family:${letterFont};font-size:${copy.size}px;color:${copy.color || 'inherit'};--letter-fade:${copy.fade}s">
        ${copy.rich ? richText(gift.letter) : html(gift.letter)}
      </div>`
    : optionalText(gift.letter, 'gift-letter')
  const video = gift.media && gift.type === 'video' ? `<video class="gift-media" src="${html(mediaUrl(gift.media))}" controls playsinline preload="metadata" aria-label="祝福视频"></video>` : ''
  const image = gift.media && gift.type === 'image' ? `<img class="gift-media" src="${html(mediaUrl(gift.media))}" alt="${html(gift.title)}">` : ''
  panel.show('gift', `<section class="panel-card ritual-card gift-card" data-gift-stage="${stage}">
    ${closeButton}
    <span class="ritual-mark">${icon(stage === 'open' ? 'star' : 'gift', 28)}</span>
    ${stage === 'open' ? `
      <h2 tabindex="-1" id="panel-title">${html(gift.title || '圣诞快乐')}</h2>
      ${optionalText([config.recipient, config.date].filter(Boolean).join(' · '), 'gift-recipient')}
      ${image}${video}
      ${letter}
      ${optionalText(config.blessing, 'gift-blessing')}
      ${optionalText(config.sender && `—— ${config.sender}`, 'gift-signature')}
      ${optionalText(copy?.ending || '', 'gift-ending')}
      <button type="button" class="quiet-button" data-panel-action="close">回到星空</button>
    ` : `
      <h2 tabindex="-1" id="panel-title">${stage === 'sealed' ? '有一份礼物等你' : '星光正在亮起'}</h2>
      ${stage === 'sealed' ? `<p>${html(copy?.giftHint || '拆开丝带，看看里面藏着什么。')}</p><button type="button" class="primary-button" data-panel-action="unwrap">拉开丝带</button>` : ''}
    `}
  </section>`)
}

const shortcuts = [
  ['Space', '散开或聚合'], ['1 / 2 / 3', '切换艺术主题'], ['A', '回忆相册'], ['← / →', '翻阅照片'],
  ['W', '圣诞许愿'], ['H', '爱心动画'], ['G', '唤出礼物'], ['F', '全屏'], ['M', '音乐'], ['Esc', '退出当前交互'],
]
const hands = [
  ['张掌停住 / 握拳', '散开 / 聚合'], ['张掌同时左右平移', '旋转圣诞树'], ['食指加小指', '循环切换主题'],
  ['单食指停住／横拨', '打开相册，左上一张、右下一张'], ['捏合松开／捏住移动', '确认／拖动照片'], ['双掌靠近或远离', '缩小或放大'],
  ['竖起拇指', '许愿，放下后再举起可确认'], ['双手比心', '播放爱心，默认接续礼盒'],
]

export function helpPanel(panel: Panels) {
  const guide = (items: string[][], keys: boolean) => items.map(([control, result]) =>
    `<div><dt>${keys ? `<kbd>${html(control)}</kbd>` : html(control)}</dt><dd>${html(result)}</dd></div>`).join('')
  panel.show('help', `<section class="panel-card help-panel">
    ${closeButton}
    <header class="panel-heading"><h2 tabindex="-1" id="panel-title">操作指南</h2></header>
    <section class="guide-pdf" aria-labelledby="guide-pdf-title">
      <div>
        <h3 id="guide-pdf-title">手势图解 PDF</h3>
        <p class="panel-secondary">按图对照手势、触发方式与操作效果。</p>
      </div>
      <div class="guide-pdf-links">
        <a class="primary-button" href="${html(gestureGuideUrl)}" target="_blank" rel="noopener">查看 PDF<span class="sr-only">（在新标签页打开）</span></a>
        <a class="quiet-button" href="${html(gestureGuideUrl)}" download="星愿手势操作指南.pdf">下载 PDF</a>
      </div>
    </section>
    <section class="guide-about" aria-labelledby="guide-about-title">
      <h3 id="guide-about-title">项目介绍</h3>
      <p class="panel-secondary">「星愿」是一份可定制的 3D 圣诞礼物。在樱花之梦、极光之境与星月夜中，你可以用照片装饰圣诞树、放飞愿望，或拆开装着祝福与情书的礼盒。</p>
    </section>
    <p class="panel-secondary">拖动旋转场景，滚轮或双指缩放。点击树上的拍立得，或者找一找树下的礼盒。</p>
    <div class="guide-columns">
      <div><h3>键盘</h3><dl>${guide(shortcuts, true)}</dl></div>
      <div><h3>默认手势</h3><dl>${guide(hands, false)}</dl><p class="panel-secondary">让整只手入镜。做静态手势时保持约半秒，看到识别提示后再做下一个动作。</p></div>
    </div>
    <button type="button" class="primary-button" data-panel-action="close">回到场景</button>
  </section>`)
}
