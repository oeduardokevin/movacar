// =====================================================================
//  movacar.com.br/parceria · Proposta de parceria para oficinas,
//  concessionárias e lojas de seminovos.
//  Link para mandar no WhatsApp. Dá para personalizar:
//    /parceria?para=Auto%20Center%20Silva            → "Proposta para Auto Center Silva"
//    /parceria?para=VN%20Seminovos&tipo=concessionaria → destaca o pós-venda
//  Valores das indicações vêm de Configurações (settings.referral).
// =====================================================================
import { useEffect, useMemo, useState } from 'react'
import { Check, MessageCircle, ArrowRight, Wallet, Gift, ShieldCheck, FileText, QrCode, Smartphone, Sparkles, Users, Store, Wrench, Car, Phone, ArrowDown, Repeat, Trophy, Handshake, MapPin, Camera } from 'lucide-react'
import { BRAND, SIZES, SERVICE } from '../config'
import { useStore } from '../lib/store'
import { money0, phoneMask } from '../lib/format'
import { promoInfo } from '../lib/promo'
import { referralCfg, firstFor, firstRange, firstGroups } from '../lib/referrals'
import { appHref } from '../lib/hosts'
import { Button, Logo, LiquidBackground, ThemeToggle } from '../components/ui'
import { Reveal, FAQ, useAnchorScroll } from './Landing'
import './landing.css'
import './home.css'
import './partnership.css'

const photo = (f, w) => `/fotos/${f}-${w}.webp`
const PHONE = phoneMask(BRAND.whatsapp.replace(/^55/, ''))
const wa = (text) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`

// ?para=Nome&tipo=oficina|concessionaria (só no navegador; a página pronta sai genérica)
function useAudience() {
  const [a, setA] = useState({ name: '', kind: '' })
  useEffect(() => {
    try {
      const p = new URLSearchParams(location.search)
      const name = (p.get('para') || '').replace(/[<>]/g, '').trim().slice(0, 60)
      const k = (p.get('tipo') || '').toLowerCase()
      setA({ name, kind: /conces|loja|semin/.test(k) ? 'loja' : /ofic|mec/.test(k) ? 'oficina' : '' })
    } catch { /* sem parâmetros */ }
  }, [])
  return a
}

export default function Partnership() {
  const settings = useStore((st) => st.settings)
  const cfg = referralCfg(settings)
  const aud = useAudience()
  const promo = promoInfo(settings)
  const firstFrom = Math.min(...SIZES.map((z) => { const list = settings.prices?.[z.id] ?? z.price; return promo ? Math.min(promo.prices?.[z.id] ?? promo.price, list) : list }))
  const firstTo = Math.max(...SIZES.map((z) => { const list = settings.prices?.[z.id] ?? z.price; return promo ? Math.min(promo.prices?.[z.id] ?? promo.price, list) : list }))
  const listFrom = Math.min(...SIZES.map((z) => settings.prices?.[z.id] ?? z.price))
  const discount = promo ? listFrom - firstFrom : 0
  const range = firstRange(cfg)
  const rangeTxt = range.min === range.max ? money0(range.min) : `${money0(range.min)} a ${money0(range.max)}`
  const talk = wa(`Olá! Vi a proposta de parceria da Movacar e quero conversar.${aud.name ? ` Sou da ${aud.name}.` : ''}`)

  useAnchorScroll()
  useEffect(() => { try { document.title = 'Parceria Movacar · Indique e ganhe a cada carro lavado' } catch { /* noop */ } }, [])

  return (
    <div className="h2 pp">
      <header className="pp-nav">
        <div className="pp-nav-in">
          <a className="h2-logo" href="/" aria-label={`${BRAND.name}: página inicial`}><Logo size={26} /></a>
          <span className="pp-nav-tag">Proposta de parceria</span>
          <div className="pp-nav-cta">
            <ThemeToggle />
            <Button size="sm" variant="whats" icon={MessageCircle} href={talk} target="_blank" rel="noopener">Conversar</Button>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------ topo */}
      <section className="pp-hero">
        <LiquidBackground />
        <div className="pp-hero-in">
          <div className="pp-hero-copy">
            {aud.name
              ? <span className="pp-for"><Handshake aria-hidden="true" />Proposta para <b>{aud.name}</b></span>
              : <span className="pp-eyebrow">Para oficinas, concessionárias e lojas de seminovos</span>}
            <h1>Seu cliente com o carro limpo em casa. <em>Você ganha a cada indicação.</em></h1>
            <p className="pp-lead">Indique a lavagem a domicílio da {BRAND.name} e receba <b>{rangeTxt} no Pix</b> por cliente novo que lavar com a gente, conforme o carro. Lavamos na casa do cliente ou aí mesmo, no seu estabelecimento. Sem custo, sem meta e sem contrato.</p>
            <div className="pp-ctas">
              <Button size="lg" variant="aqua" icon={MessageCircle} href={talk} target="_blank" rel="noopener">Quero ser parceiro</Button>
              <Button size="lg" variant="ghost" href="#simulador" icon={ArrowDown}>Simular quanto recebo</Button>
            </div>
            <ul className="pp-proof">
              <li><Check aria-hidden="true" />Pagamento todo mês, até o dia 5</li>
              <li><Check aria-hidden="true" />Lista com nome e data de cada cliente</li>
              <li><Check aria-hidden="true" />Encerre quando quiser</li>
            </ul>
          </div>

          <div className="pp-hero-art" aria-hidden="true">
            <div className="pp-payout">
              <div className="pp-payout-head"><span className="pp-dot" /><b>Fechamento do mês</b><small>exemplo</small></div>
              <ul>
                <li><span>04/11 · Marcos</span><span>Hatch</span><b>{money0(firstFor(cfg, 'P'))}</b></li>
                <li><span>09/11 · Juliana</span><span>SUV</span><b>{money0(firstFor(cfg, 'SUV'))}</b></li>
                <li><span>12/11 · Juliana</span><span>assinou plano</span><b>{money0(cfg.plan)}</b></li>
                <li><span>18/11 · Rafael</span><span>Picape grande</span><b>{money0(firstFor(cfg, 'G'))}</b></li>
              </ul>
              <div className="pp-payout-total"><span>Pix para você</span><b className="num">{money0(firstFor(cfg, 'P') + firstFor(cfg, 'SUV') + firstFor(cfg, 'G') + cfg.plan)}</b></div>
            </div>
            <div className="pp-qr-chip"><QrCode /><span><b>QR Code só seu</b><small>no balcão e nos cartões</small></span></div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ por que */}
      <section className="pp-sec" id="por-que">
        <div className="h2-wrap">
          <Reveal className="pp-head">
            <span className="pp-kicker">Por que faz sentido</span>
            <h2>Um serviço a mais para quem já confia em você.</h2>
            <p>Seu cliente já precisa lavar o carro. Com a parceria, você resolve isso para ele e ainda ganha por isso.</p>
          </Reveal>
          <div className="pp-why">
            {[
              [Wallet, 'Renda extra sem trabalho', 'Você só entrega um cartão ou deixa o QR Code no balcão. A gente atende, lava e cobra o cliente.'],
              [aud.kind === 'loja' ? Car : Wrench, aud.kind === 'loja' ? 'Pós-venda que o cliente lembra' : 'O carro sai do serviço e fica impecável', aud.kind === 'loja' ? 'Quem acabou de comprar quer o carro sempre bonito. Você entrega isso sem montar nada.' : 'O cliente pega o carro na oficina e lava em casa, sem precisar levar em outro lugar.'],
              [ShieldCheck, 'Nenhum custo, nenhum risco', 'Não tem taxa, meta nem fidelidade. Se não fizer sentido, é só parar.'],
              [FileText, 'Tudo às claras', 'Cada cliente fica registrado com o seu código. Todo mês você recebe a lista com nome e data.'],
            ].map(([Icon, t, d], k) => (
              <Reveal key={t} delay={k * 0.06} className="pp-card">
                <span className="pp-ico"><Icon aria-hidden="true" /></span>
                <h3>{t}</h3>
                <p>{d}</p>
              </Reveal>
            ))}
          </div>

          {/* Dois jeitos de trabalhar: indicar (lava na casa do cliente) ou lavar no próprio estabelecimento */}
          <Reveal className="pp-head pp-ways-head" id="dois-jeitos">
            <span className="pp-kicker">Dois jeitos de trabalhar com a gente</span>
            <h2>Na casa do seu cliente ou aí no seu estabelecimento.</h2>
            <p>Escolha um, ou use os dois. A lavagem é a mesma: completa, por fora e por dentro.</p>
          </Reveal>
          <div className="pp-ways">
            <Reveal className="pp-way">
              <span className="pp-way-tag">Indicação</span>
              <span className="pp-ico pp-ico-lg"><Smartphone aria-hidden="true" /></span>
              <h3>Seu cliente agenda e a gente vai até ele</h3>
              <p>Você indica pelo QR Code ou pelo link. A gente lava na casa ou no trabalho do cliente, ele paga para a Movacar e você recebe {rangeTxt} no Pix por cliente novo.</p>
              <ul className="pp-way-list">
                <li><Check aria-hidden="true" />Você não mexe com dinheiro nem com agenda</li>
                <li><Check aria-hidden="true" />O cliente só paga depois de ver o carro pronto</li>
                <li><Check aria-hidden="true" />Pix para você todo mês, com a lista dos clientes</li>
              </ul>
            </Reveal>
            <Reveal className="pp-way pp-way-hl" delay={0.08}>
              <span className="pp-way-tag">No seu estabelecimento</span>
              <span className="pp-ico pp-ico-lg"><Store aria-hidden="true" /></span>
              <h3>A gente lava o carro aí, onde ele já está</h3>
              <p>O seu cliente contrata a lavagem com vocês e paga para vocês. A gente vai até o seu estabelecimento, lava o carro ali mesmo e vocês repassam para a Movacar o valor combinado por carro.</p>
              <ul className="pp-way-list">
                <li><Check aria-hidden="true" />Vocês definem o preço para o cliente e ficam com a diferença</li>
                <li><Check aria-hidden="true" />{aud.kind === 'loja' ? 'Entregue o carro vendido limpinho, sem montar lava-jato' : 'O carro sai do serviço já lavado, sem o cliente levar a outro lugar'}</li>
                <li><Check aria-hidden="true" />Levamos equipamento e produtos. Só precisamos de uma torneira e uma tomada perto do carro</li>
              </ul>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ como funciona */}
      <section className="pp-sec pp-alt" id="como-funciona">
        <div className="h2-wrap">
          <Reveal className="pp-head">
            <span className="pp-kicker">Como funciona</span>
            <h2>Três passos, e o seu trabalho acaba no primeiro.</h2>
          </Reveal>
          <ol className="pp-steps">
            {[
              [QrCode, 'Deixamos o material no seu balcão', 'Um display e cartões com um QR Code que é só seu. Levamos impresso, sem custo.'],
              [Smartphone, 'Seu cliente agenda em 2 minutos', 'Ele aponta a câmera e escolhe o horário. Se preferir o WhatsApp, o seu código vai junto na mensagem.'],
              [Wallet, 'Você recebe no Pix todo mês', `Até o dia 5, mandamos a lista de quem lavou e pagamos: ${rangeTxt} por cliente novo.`],
            ].map(([Icon, t, d], k) => (
              <Reveal as="li" key={t} delay={k * 0.08} className="pp-step">
                <span className="pp-step-n">{k + 1}</span>
                <span className="pp-ico"><Icon aria-hidden="true" /></span>
                <h3>{t}</h3>
                <p>{d}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------ quanto recebe + simulador */}
      <section className="pp-sec" id="simulador">
        <div className="h2-wrap">
          <Reveal className="pp-head">
            <span className="pp-kicker">Quanto você recebe</span>
            <h2>Valores fixos, fáceis de conferir.</h2>
          </Reveal>
          <div className="pp-earn">
            <div className="pp-rates">
              <Reveal className="pp-rate pp-rate-main">
                <span className="pp-ico"><Users aria-hidden="true" /></span>
                <span>Por cliente novo que fizer a 1ª lavagem e pagar, conforme o carro:</span>
                <ul className="pp-bysize">
                  {firstGroups(cfg).map((g) => <li key={g.ids.join()}><span>{g.label}<small>ex.: {g.hint}</small></span><b className="num">{money0(g.v)}</b></li>)}
                </ul>
              </Reveal>
              {cfg.plan > 0 && (
                <Reveal className="pp-rate" delay={0.06}>
                  <span className="pp-ico"><Repeat aria-hidden="true" /></span>
                  <b className="num">+ {money0(cfg.plan)}</b>
                  <span>se esse cliente assinar um plano mensal</span>
                </Reveal>
              )}
              {cfg.bonusAt > 0 && cfg.bonus > 0 && (
                <Reveal className="pp-rate" delay={0.12}>
                  <span className="pp-ico"><Trophy aria-hidden="true" /></span>
                  <b className="num">+ {money0(cfg.bonus)}</b>
                  <span>de bônus no mês em que você chegar a {cfg.bonusAt} clientes</span>
                </Reveal>
              )}
            </div>
            <Simulator cfg={cfg} />
          </div>
          <p className="pp-note">O valor pode ir para a empresa ou direto para quem indica no balcão: vendedor, atendente ou mecânico. É só nos passar a chave Pix.</p>
        </div>
      </section>

      {/* ------------------------------------------------ concessionárias */}
      <section className="pp-sec pp-alt" id="pos-venda">
        <div className="h2-wrap">
          <Reveal className={`pp-gift ${aud.kind === 'loja' ? 'is-hl' : ''}`}>
            <span className="pp-ico pp-ico-lg"><Gift aria-hidden="true" /></span>
            <div>
              <span className="pp-kicker">Para concessionárias e lojas</span>
              <h2>1ª lavagem de presente no pós-venda.</h2>
              <p>Além de indicar, a loja pode dar um vale de lavagem para quem comprou o carro. O cliente agenda quando quiser e lembra de vocês na primeira vez que o carro brilhar de novo.</p>
              <p className="pp-gift-price">Cada vale custa o preço da 1ª lavagem do porte do carro: <b>{firstFrom === firstTo ? money0(firstFrom) : `${money0(firstFrom)} a ${money0(firstTo)}`}</b>.</p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ o que o cliente recebe */}
      <section className="pp-sec" id="servico">
        <div className="h2-wrap pp-service">
          <Reveal className="pp-head pp-head-left">
            <span className="pp-kicker">O que o seu cliente recebe</span>
            <h2>Lavagem completa, onde o carro estiver.</h2>
            <p>A equipe vai até a casa ou o trabalho com todo o equipamento. O cliente só paga no final, depois de ver o carro pronto, por Pix, cartão ou dinheiro.</p>
            {discount > 0 && <p className="pp-deal"><Sparkles aria-hidden="true" />Cliente novo paga {money0(discount)} a menos na 1ª lavagem: a partir de {money0(firstFrom)}.</p>}
          </Reveal>
          <Reveal className="pp-incl" delay={0.06}>
            <div>
              <h3>Por fora</h3>
              <ul>{SERVICE.outside.map((x) => <li key={x}><Check aria-hidden="true" />{x}</li>)}</ul>
            </div>
            <div>
              <h3>Por dentro</h3>
              <ul>{SERVICE.inside.map((x) => <li key={x}><Check aria-hidden="true" />{x}</li>)}</ul>
            </div>
          </Reveal>
        </div>
        <div className="h2-wrap">
          <div className="pp-ba">
            {[['jetour-externo', 'Antes e depois de um SUV lavado por fora, na garagem do cliente'], ['crv-interno', 'Antes e depois do interior de um carro, com bancos e tapetes limpos'], ['jetour-interno', 'Antes e depois do painel e dos bancos de um SUV']].map(([f, alt], k) => (
              <Reveal as="figure" key={f} delay={k * 0.06} className="pp-ba-item">
                <img src={photo(`antes-depois-${f}`, 720)} srcSet={`${photo(`antes-depois-${f}`, 720)} 720w, ${photo(`antes-depois-${f}`, 1200)} 1200w`} sizes="(max-width: 760px) 92vw, 340px" loading="lazy" decoding="async" alt={alt} width="720" height="477" />
              </Reveal>
            ))}
          </div>
          <p className="pp-note"><Camera aria-hidden="true" />Trabalhos reais da equipe. Toda lavagem tem foto de antes e depois no app do cliente.</p>
        </div>
      </section>

      {/* ------------------------------------------------ quem somos */}
      <section className="pp-sec pp-alt" id="quem-somos">
        <div className="h2-wrap">
          <Reveal className="h2-team">
            <figure className="h2-team-photo">
              <img src={photo('equipe', 640)} srcSet={`${photo('equipe', 640)} 640w, ${photo('equipe', 1080)} 1080w`} sizes="(max-width: 760px) 92vw, 420px" width="640" height="800" loading="lazy" decoding="async" alt="Eduardo, Pedro e Samuel, os sócios da Movacar" />
            </figure>
            <div className="h2-team-txt">
              <span className="h2-team-tag"><Users aria-hidden="true" />Quem somos</span>
              <h2>Somos o Eduardo, o Pedro e o Samuel.</h2>
              <p>A {BRAND.name} é uma empresa de lavagem a domicílio com base em Justinópolis, atendendo BH e região. Os três sócios vão juntos em todo atendimento: quem conversa com você é quem cuida do carro do seu cliente.</p>
              <blockquote>“Cuidamos de cada carro como se fosse o nosso: com calma, do jeito certo e atentos a cada detalhe.”</blockquote>
              <ul className="h2-team-list">
                <li><MapPin aria-hidden="true" />Base em Justinópolis, perto de Venda Nova</li>
                <li><Camera aria-hidden="true" />Fotos de antes e depois em toda lavagem</li>
                <li><ShieldCheck aria-hidden="true" />O cliente só paga depois de ver o carro pronto</li>
              </ul>
              <div className="pp-links">
                <a href={`https://instagram.com/${BRAND.instagram}`} target="_blank" rel="noopener">@{BRAND.instagram}</a>
                <a href="/">movacar.com.br</a>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------ regras */}
      <section className="pp-sec" id="regras">
        <div className="h2-wrap">
          <Reveal className="pp-head">
            <span className="pp-kicker">Regras claras</span>
            <h2>O combinado, sem letra miúda.</h2>
          </Reveal>
          <Reveal className="pp-rules">
            {[
              'Conta só cliente novo, que nunca lavou com a Movacar.',
              'O valor é pago depois que a lavagem é feita e paga. Agendou e cancelou não conta.',
              'O cliente precisa chegar pelo seu QR Code, pelo seu link ou com o seu código no WhatsApp.',
              'Pagamento por Pix até o dia 5 do mês seguinte, com a lista dos clientes.',
              'Se os valores mudarem, avisamos com 30 dias de antecedência.',
              'Qualquer um dos lados pode encerrar a parceria quando quiser.',
            ].map((t) => <p key={t}><Check aria-hidden="true" />{t}</p>)}
          </Reveal>
        </div>
      </section>

      <div className="pp-faq">
        <FAQ title="Perguntas dos parceiros" items={[
          ['Preciso pagar alguma coisa?', 'Não. O material do balcão e os cartões são por nossa conta, e não existe taxa, mensalidade nem meta.'],
          ['Como vocês sabem que o cliente veio por mim?', 'Cada parceiro tem um código próprio, que vai no QR Code, no link e na mensagem do WhatsApp. O cliente fica registrado no nosso sistema com esse código.'],
          ['Quando e como eu recebo?', `Por Pix, até o dia 5 do mês seguinte. Antes do pagamento mandamos a lista com o nome e a data de cada cliente para você conferir.`],
          ['Quem do meu time pode receber?', 'Quem você preferir: a empresa ou a pessoa que indica no balcão, como o vendedor, o atendente ou o mecânico.'],
          ['E se o cliente tiver algum problema com a lavagem?', 'O cliente só paga no final, depois de ver o carro pronto. Qualquer problema, você nos avisa e a gente resolve direto com ele.'],
          ['Vocês lavam aqui no nosso estabelecimento?', 'Sim. Se tiver uma torneira e uma tomada perto do carro, a gente leva o resto: equipamento e produtos. Nesse formato, o cliente paga para vocês e vocês repassam para a Movacar o valor combinado por carro.'],
          ['Onde vocês atendem?', `Belo Horizonte e região, a partir de Justinópolis. No agendamento o cliente já vê se tem taxa de deslocamento antes de confirmar.`],
        ]} />
      </div>

      {/* ------------------------------------------------ final */}
      <section className="pp-final">
        <LiquidBackground />
        <Reveal className="pp-final-in">
          <span className="pp-kicker">Próximo passo</span>
          <h2>Vamos conversar 10 minutos?</h2>
          <p>A gente passa aí, mostra o material e deixa tudo pronto no seu balcão no mesmo dia.</p>
          <div className="pp-ctas center">
            <Button size="lg" variant="aqua" icon={MessageCircle} href={talk} target="_blank" rel="noopener">Chamar no WhatsApp</Button>
            <Button size="lg" variant="ghost" icon={Phone} href={`tel:+${BRAND.whatsapp}`}>{PHONE}</Button>
          </div>
        </Reveal>
      </section>

      <footer className="pp-foot">
        <div className="h2-wrap pp-foot-in">
          <Logo size={18} />
          <span>{BRAND.tagline}. {BRAND.city}.</span>
          <a href="/">Conhecer o site</a>
          <a href={appHref('/agendar')}>Agendar uma lavagem<ArrowRight aria-hidden="true" /></a>
        </div>
      </footer>
    </div>
  )
}

// Simulação: o parceiro escolhe quantos clientes de cada faixa e vê o Pix do mês
function Simulator({ cfg }) {
  const groups = firstGroups(cfg)
  const [q, setQ] = useState(() => Object.fromEntries(groups.map((g, k) => [g.ids.join(), k === 0 ? 3 : 5])))
  const [plans, setPlans] = useState(1)
  const count = (g) => q[g.ids.join()] ?? 0
  const n = groups.reduce((a, g) => a + count(g), 0)
  const p = Math.min(plans, n)
  const washes = groups.reduce((a, g) => a + count(g) * g.v, 0)
  const bonus = cfg.bonusAt > 0 && n >= cfg.bonusAt ? cfg.bonus : 0
  const total = washes + p * cfg.plan + bonus
  const year = useMemo(() => total * 12, [total])
  const step = (key, d) => setQ((x) => ({ ...x, [key]: Math.max(0, Math.min(40, (x[key] ?? 0) + d)) }))
  return (
    <Reveal className="pp-sim" delay={0.08}>
      <div className="pp-sim-head"><b>Simule o seu mês</b><small>quantos clientes lavaram, por tipo de carro</small></div>
      <div className="pp-steppers">
        {groups.map((g) => (
          <div key={g.ids.join()} className="pp-stepper">
            <span className="pp-st-name">{g.label}<small>{money0(g.v)} cada</small></span>
            <div className="pp-st-ctl">
              <button type="button" onClick={() => step(g.ids.join(), -1)} aria-label={`Menos um: ${g.label}`} disabled={!count(g)}>−</button>
              <b className="num" aria-live="polite">{count(g)}</b>
              <button type="button" onClick={() => step(g.ids.join(), 1)} aria-label={`Mais um: ${g.label}`}>+</button>
            </div>
          </div>
        ))}
      </div>
      {cfg.plan > 0 && (
        <label className="pp-range">
          <span>Desses, assinaram plano mensal <b className="num">{p}</b></span>
          <input type="range" min="0" max={Math.max(1, n)} value={p} onChange={(e) => setPlans(+e.target.value)} style={{ '--p': `${(p / Math.max(1, n)) * 100}%` }} />
        </label>
      )}
      <dl className="pp-sim-rows">
        <div><dt>{n} {n === 1 ? 'cliente novo' : 'clientes novos'}</dt><dd className="num">{money0(washes)}</dd></div>
        {cfg.plan > 0 && <div><dt>{p} × {money0(cfg.plan)} (planos)</dt><dd className="num">{money0(p * cfg.plan)}</dd></div>}
        {cfg.bonusAt > 0 && <div className={bonus ? '' : 'pp-off'}><dt>Bônus de {cfg.bonusAt} clientes</dt><dd className="num">{bonus ? money0(bonus) : `faltam ${cfg.bonusAt - n}`}</dd></div>}
      </dl>
      <div className="pp-sim-total"><span>Pix no mês</span><b className="num">{money0(total)}</b></div>
      <small className="pp-sim-foot">Mantendo esse ritmo, {money0(year)} em um ano. É uma simulação: o valor real depende de quantos clientes lavarem.</small>
    </Reveal>
  )
}
