// =====================================================================
//  Cobrança no cartão pelo Tap do Mercado Pago (o celular vira maquininha)
//
//  O Mercado Pago não tem integração oficial para um site abrir o Tap já com
//  o valor. Então fazemos o melhor possível, sem depender de nada pago:
//   1. Copiamos o valor (ex.: "90,00") para colar na tela de cobrança.
//   2. Android: tentamos o link antigo da Point, que abre o app do Mercado Pago
//      na tela de cobrança com o valor e o tipo de cartão já preenchidos.
//      Se o app não aceitar esse link, o botão "Só abrir o app" abre o app.
//   3. iPhone: abrimos o app do Mercado Pago (o iOS não deixa ir direto ao Tap).
//  A confirmação continua manual: tocar em "Pago" depois de ver "Aprovado".
// =====================================================================
const PKG = 'com.mercadopago.wallet'
const POINT = 'secure.mlstatic.com/org-img/point/app/index.html'

export const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
export const isIOS = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

// Abre o app do Mercado Pago na cobrança, com o valor (Android) ou só o app (iPhone)
export function mpChargeUrl({ amount, description, method }) {
  const q = new URLSearchParams({
    amount: (Math.round(Number(amount) * 100) / 100).toFixed(2),
    description: String(description || 'Lavagem Movacar').slice(0, 60),
    card_type: method === 'Débito' ? 'debit_card' : 'credit_card',
  })
  if (isAndroid()) return `intent://${POINT}?${q}#Intent;scheme=https;package=${PKG};end`
  if (isIOS()) return 'mercadopago://'
  return null
}

// Só abre o app do Mercado Pago (para escolher Cobrar › Tap e colar o valor)
export function mpAppUrl() {
  if (isAndroid()) return `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${PKG};end`
  if (isIOS()) return 'mercadopago://'
  return null
}
