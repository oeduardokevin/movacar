# Movacar — Site + Plataforma de Agendamento (PWA)

Site de vendas e aplicativo de agendamento para lavagem de carro a domicílio, em um único projeto: site institucional, agendamento em etapas, área do cliente, painel da equipe e área para parceiros autônomos (modelo marketplace).

## Funcionalidades

- **Site de vendas** com apresentação do serviço
- **Agendamento em etapas**, sem precisar criar conta antes de agendar
- **Área do cliente**: próximas lavagens, status em tempo real, histórico, carros cadastrados
- **Painel da equipe**: agenda, clientes, financeiro, parceiros, configurações
- **Área do parceiro** (modelo marketplace, lavadores autônomos)
- **Acompanhamento ao vivo da lavagem**, com fotos de antes/depois e notificações por etapa
- **Controle de estoque** de produtos, com lista de compras automática
- **Planos mensais recorrentes**, com cobrança via Mercado Pago
- **PWA** — instalável como aplicativo, com tema claro/escuro

## Stack técnica

| Camada | Tecnologia |
|---|---|
| Frontend | React + Vite (SSR + pré-renderização) |
| Backend / Banco de dados | Supabase (Postgres, Auth, RLS, Storage) |
| Pagamentos | Mercado Pago (assinaturas recorrentes) |
| Deploy | Vercel |

## Estrutura do projeto

```
src/            site, app do cliente, painel da equipe e área do parceiro
public/         assets estáticos e PWA
supabase/       schema e políticas de segurança (RLS) versionados
scripts/        utilitários de build (pré-renderização)
```

## Rodando localmente

Pré-requisitos: Node.js 18+ e um projeto [Supabase](https://supabase.com).

```bash
npm install
npm run dev
```

| Comando | Descrição |
|---|---|
| `npm run dev` | ambiente de desenvolvimento |
| `npm run rede` | ambiente de desenvolvimento acessível pela rede local |
| `npm run build` | build de produção (client + SSR + pré-renderização) |
| `npm run preview` | pré-visualização do build |

## Segurança

Controle de acesso aplicado via Row Level Security diretamente no banco de dados Postgres. Fotos do serviço (antes/depois) ficam em storage com acesso restrito ao cliente dono do agendamento e à equipe.

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](./LICENSE).

---

Desenvolvido por **Eduardo Kevin** — [GitHub](https://github.com/oeduardokevin)
