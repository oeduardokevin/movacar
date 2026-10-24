// =====================================================================
//  Página pronta para o Google (pré-renderização no build)
//  IS_SSR: o build está gerando o HTML (scripts/prerender.mjs liga window.__MOVACAR_SSR__).
//  FROM_SSR: no navegador, a página já veio pronta do servidor (o #root tinha conteúdo
//  antes de o React montar). Nesse caso o topo da página não refaz a animação de entrada.
//  STILL: qualquer um dos dois — usar em `initial={STILL ? false : {...}}`.
// =====================================================================
export const IS_SSR = typeof window !== 'undefined' && window.__MOVACAR_SSR__ === true
export const FROM_SSR = !IS_SSR && typeof document !== 'undefined' && Boolean(document.getElementById('root')?.firstElementChild)
export const STILL = IS_SSR || FROM_SSR
