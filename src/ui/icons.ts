const paths = {
  star: '<path d="M12 2c1.1 6 4 8.9 10 10-6 1.1-8.9 4-10 10-1.1-6-4-8.9-10-10 6-1.1 8.9-4 10-10Z"/><path d="M20 3v4m-2-2h4"/>',
  music: '<path d="M9 18V5l11-2v13M9 18c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Zm11-2c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Z"/>',
  camera: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  fullscreen: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  immersion: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  setting: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.45"/><circle cx="15" cy="17" r="2.45"/>',
  scatter: '<path d="M12 2.5v3m0 13v3M2.5 12h3m13 0h3M5.3 5.3l2.1 2.1m9.2 9.2 2.1 2.1m0-13.4-2.1 2.1m-9.2 9.2-2.1 2.1"/><circle cx="12" cy="12" r="2"/>',
  gather: '<path d="M12 3v4m0 10v4M3 12h4m10 0h4M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/><path d="m12 8 1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2L12 8Z"/>',
  album: '<rect x="5" y="3" width="14" height="18" rx="1.6"/><path d="M5 15h14m-12-1 3.6-3.5 2.8 2.5 2.2-1.8L19 14"/><circle cx="14.5" cy="8" r="1.2"/>',
  wish: '<path d="M12 2.5 14 9l6.5 2-6.5 2-2 6.5-2-6.5-6.5-2 6.5-2 2-6.5Z"/><path d="M19.5 15.5v5m-2.5-2.5h5M4 4v4M2 6h4"/>',
  heart: '<path d="M20.5 5.8a4.7 4.7 0 0 0-6.9 0L12 7.4l-1.6-1.6a4.7 4.7 0 0 0-6.9 6.4l1.7 1.7L12 21l6.8-7.1 1.7-1.7a4.7 4.7 0 0 0 0-6.4Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.55 2.55 0 0 1 4.45-1.52c1.26 1.57.2 2.97-1.12 3.84A2.3 2.3 0 0 0 12 13m0 3.7v.1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  play: '<path d="M8 5.5 19 12 8 18.5v-13Z"/>',
  pause: '<path d="M9 6v12m6-12v12"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5m-9.5-12.2v5.4M7.8 10.5h5.4"/>',
  gift: '<rect x="4.5" y="10" width="15" height="10.5" rx="1"/><rect x="2.5" y="6.8" width="19" height="4" rx="1"/><path d="M12 7v13m0-13S5.8 7.5 5.8 4.5 9.2 2 12 7Zm0 0s6.2.5 6.2-2.5S14.8 2 12 7Z"/>',
  mouse: '<rect x="6.5" y="2.5" width="11" height="19" rx="5.5"/><path d="M12 6v3"/>',
} as const

export type Icon = keyof typeof paths

export const icon = (name: Icon, size = 20) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
