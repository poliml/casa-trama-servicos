# Casa Trama · Serviços

App para acompanhar serviços de **lavagem, impermeabilização e reparo** de tapetes, estofados e móveis enviados por lojas a empresas prestadoras (ou feitos na própria loja).

> Projeto de demonstração. **Casa Trama**, as lojas, as empresas, as pessoas e os clientes são fictícios. Os telefones usam o DDD 00, que não existe.

## O que o app faz

| Papel | O que vê e faz |
| --- | --- |
| **Administrador** | Visão geral das 3 lojas, aprovação de cadastros, **painel de qualidade** (tempo médio, % no prazo, mês a mês, por loja, por empresa, por vendedor, motivos dos atrasos, atrasados sem follow-up), cadastro de empresas e serviços, exportação de atrasados. |
| **Responsável da loja** | Pedidos da loja, atrasados (com exportação), aprovação dos cadastros da loja. |
| **Vendedor** | Só os próprios pedidos. Itens prontos para o cliente, **atrasados com exportação em Excel e PDF** para mandar às empresas e **follow-up** de cada atraso (motivo, observação, quem falou com a empresa e novo prazo prometido). |
| **Funcionário** | Rotina da loja: buscar no prestador, serviços na loja, prontos para entregar, enviados hoje. |
| **Motorista** | Retiradas (com fotos) e entregas na casa do cliente. |

Regras principais:

- Cada item tem **etapas**: aguardando retirada → enviado → em serviço → pronto → recebido na loja → entregue (itens feitos na própria loja pulam envio e recebimento).
- O **prazo** vem da empresa escolhida (dias corridos ou úteis) e conta a partir do envio.
- O vendedor pode **prorrogar o prazo** só ao registrar um follow-up. O item mostra o prazo prometido, mas **os indicadores continuam medindo o atraso pelo prazo original**.
- **Funciona sem internet**: tudo fica salvo no aparelho e é enviado quando a conexão volta. Mudanças de etapa e follow-ups são registros novos, então nada se perde se duas pessoas mexerem no mesmo item offline.
- **Esqueci minha senha**: a pessoa informa o e-mail na tela de entrada, recebe um link, define uma nova senha (mínimo de 8 caracteres) e já entra no app. A tela responde igual exista ou não o cadastro, então não revela quem tem conta. Precisa de internet.
- Avisos dentro do app: item que chegou (vendedor), retiradas e entregas (motorista), atrasos e cadastros pendentes (administrador e responsável).

## Tecnologias

React 19 + Vite + TypeScript · Supabase (Postgres, Auth, Storage e Realtime) · PWA instalável com Workbox · IndexedDB para o modo offline · Netlify para publicar.

```
src/
  domain/      regras do processo, indicadores, avisos e exportação (sem React)
  data/        Supabase, fila offline e sincronização
  ui/          telas
supabase/migrations/   tabelas, regras de acesso (RLS) e funções
scripts/               dados fictícios e script de seed
tests/                 testes das regras, do banco e das telas
```

## Como colocar no ar

### 1. Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Abra **SQL Editor** e rode, nesta ordem, `supabase/migrations/0001_casa_trama.sql` e `supabase/migrations/0002_funcoes_privadas.sql`.
3. Em **Authentication → URL Configuration**, coloque o endereço do site (por exemplo `https://seu-site.netlify.app`) em *Site URL*.
   Coloque o mesmo endereço (e `http://localhost:5173`, se for testar no computador) também em *Redirect URLs*: é para lá que o link de **Esqueci minha senha** leva a pessoa de volta ao app. Sem isso o link do e-mail não abre o app.
4. Em **Authentication → Sign In / Providers → Email**, deixe *Confirm email* ligado (recomendado) ou desligue para a demonstração ser mais rápida.
5. Opcional, para a recuperação de senha: o texto do e-mail fica em **Authentication → Email Templates → Reset Password** (vem em inglês e pode ser traduzido). O envio padrão do Supabase é limitado a poucos e-mails por hora; para uso de verdade configure um SMTP próprio em **Authentication → SMTP Settings**.

### 2. Dados fictícios (opcional, recomendado para a demonstração)

Jeito mais simples: rode `SEED_PASSWORD=sua-senha npm run seed:sql`, abra o arquivo `supabase/seed.sql` gerado e rode no **SQL Editor**. As datas ficam relativas ao momento em que você roda, então os atrasos e o mês a mês sempre fazem sentido.

Ou, com a chave service_role, no seu computador:

```bash
npm install
cp .env.seed.example .env.seed   # preencha a URL e a chave service_role
npm run seed
```

Cria as lojas, os serviços, as empresas, 18 contas (3 aguardando aprovação) e 48 pedidos com histórico e follow-ups. Todas as contas usam a senha que você definir em `SEED_PASSWORD` (não publique essa senha: o repositório é público), por exemplo `admin@casatrama.example.com`, `ana@casatrama.example.com` (vendedora) e `joao@casatrama.example.com` (funcionário).

> A chave **service_role** ignora todas as regras de segurança. Use só no seu computador e nunca faça commit do `.env.seed` (ele já está no `.gitignore`).

Sem o seed, cadastre as lojas na tabela `lojas` e promova o primeiro administrador no SQL Editor depois de se cadastrar pelo app:

```sql
update profiles set papel = 'admin', status = 'ativo', loja_id = null where email = 'seu@email.com';
```

### 3. Rodar no computador

```bash
cp .env.example .env.local       # preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm run dev
```

### 4. GitHub e Netlify

1. Crie o repositório no GitHub e envie o projeto.
2. No Netlify: **Add new site → Import an existing project →** escolha o repositório. O `netlify.toml` já define o build (`npm run build`) e a pasta (`dist`).
3. Em **Site configuration → Environment variables**, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
4. A cada push na branch principal o Netlify publica sozinho.

A chave *anon* vai junto com o site e é pública por natureza: quem protege os dados são as regras RLS do banco.

## Testes

```bash
npm test                                   # regras, banco (Postgres local com PGlite) e dados fictícios
npx vite build --mode e2e && python3 tests/e2e/telas.py   # telas no Chrome (requer Python com Playwright)
```

O modo `e2e` troca o Supabase por um banco em memória **só para os testes de tela**. O app publicado sempre usa o Supabase.

## Segurança

- Todas as tabelas usam **Row Level Security**: cada papel só lê e grava o que pode (veja `supabase/migrations`).
- Ninguém se cadastra como administrador; papel, loja e status só mudam pelo administrador (ou pelo responsável, ao aprovar cadastros da própria loja).
- As fotos ficam num bucket privado do Storage.
- Ao sair, os dados guardados no aparelho são apagados.

## Licença

MIT
