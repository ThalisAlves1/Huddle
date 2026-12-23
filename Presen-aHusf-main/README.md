# React + TypeScript + Vite

## Reuniões setoriais com presença sem login

O painel do líder e o painel administrativo possuem o acesso **Reuniões setoriais** (`/setorial`). O responsável informa título, setor e prazo de confirmação (5 a 1440 minutos). A reunião começa na criação. Cada reunião gera um QR code que abre o formulário público no navegador do celular, em `/setorial/presenca/:token`.

O participante informa nome completo, seu setor, cargo e marca **Confirmo que participei deste huddle setorial**. Não precisa de conta. O responsável pode copiar o link, baixar o QR code, acompanhar a lista e encerrar as confirmações. A expiração também bloqueia novos envios no banco.

### Ativar no Supabase

1. No projeto Supabase já configurado com `supabase/setup.sql`, execute **`supabase/sector-huddles.sql`** no SQL Editor. O script cria duas tabelas e as RPCs do módulo. Pode ser reaplicado.
2. Confira que os líderes estão ativos e vinculados ao setor correto em `profiles.setor_id`. Líderes criam reuniões para seu próprio setor e consultam as reuniões que criaram. Administradores ativos podem gerenciar todas as reuniões setoriais.
3. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` e publique a aplicação. O QR usa o domínio onde o painel foi aberto: para acesso pelos celulares, gere o QR no endereço publicado, não em `localhost`. O `vercel.json` já encaminha as rotas para a aplicação.

As tabelas `huddles_setoriais` e `presencas_setoriais` têm RLS habilitado e nenhum acesso direto para `anon` ou `authenticated`. Acesso público ocorre somente pelas RPCs que validam o token e o prazo; a lista de participantes exige autorização no banco. As presenças setoriais têm lista própria e não entram nos indicadores/PDFs dos huddles diários.

### Acesso exclusivo à condução

Em **Administração → Usuários → Editar**, ative **Acesso exclusivo à tela de condução** para um colaborador ativo vinculado a um setor ativo. Ao entrar, a pessoa será direcionada a `/conduzir-huddle`, onde pode iniciar uma reunião do próprio setor, exibir o QR Code e encerrar as confirmações. Desmarque a mesma opção para devolver o acesso normal de colaborador.

Em instalações existentes, reaplique `supabase/sector-huddles.sql` antes de publicar o frontend atualizado. Os QR Codes continuam direcionando à rota pública de presença `/setorial/presenca/:token`.

O formulário evita duplicação em reenvios usando uma chave por reunião na sessão do navegador. Como não há login ou matrícula, os dados são autodeclarados: o sistema não verifica identidade nem impede a mesma pessoa de preencher em outro navegador. Guarde o link de presença apenas com os participantes da reunião.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Notificação de alteração de senha com Resend

A função `admin-update-auth` envia uma notificação de segurança quando um administrador altera a senha de um usuário. A nova senha não é enviada por e-mail.

Configure estes secrets em **Supabase > Edge Functions > Secrets**:

```env
RESEND_API_KEY=re_xxxxxxxxx
RESEND_FROM_EMAIL=Huddle <acesso@seu-dominio.com>
```

O endereço de envio precisa pertencer a um domínio verificado no Resend. Depois, publique novamente a função:

```bash
supabase functions deploy admin-update-auth
```

## Recuperação de senha

O login possui o fluxo **Esqueci minha senha**, usando o Supabase Auth. Para que os e-mails sejam enviados pelo Resend, configure em **Authentication > Emails > SMTP Settings**:

```text
Host: smtp.resend.com
Port: 465
Username: resend
Password: sua RESEND_API_KEY
Sender email: acesso@seu-dominio-verificado.com
Sender name: Huddle
```

Em **Authentication > URL Configuration**, configure a URL oficial da aplicação como `Site URL` e adicione às `Redirect URLs`:

```text
https://seu-dominio.com/redefinir-senha
http://localhost:5173/redefinir-senha
```

O domínio do remetente deve estar verificado no Resend. A API key deve permanecer somente no Resend/Supabase e nunca ser adicionada às variáveis `VITE_*`.
