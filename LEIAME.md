# Rumo à R1 (etapa 1)

Hoje, agenda, registro e revisões. Com `config.js` vazio, roda em modo de demonstração.

## Colocar no ar (uma vez)

1. **Supabase**: crie um projeto novo (ex.: `rumo-r1`).
2. **Banco**: em SQL Editor, cole o conteúdo de `schema.sql` e clique em Run.
3. **Contas**: em Authentication → Users → Add user, crie o seu login e o da Ágata (marque "Auto Confirm"). Cada um digita a própria senha.
4. **Sem cadastro aberto**: em Authentication → Sign In / Providers, desligue "Allow new users to sign up".
5. **Agenda**: em Edge Functions, crie a função `agenda` com o conteúdo de `supabase/functions/agenda/index.ts`, desligue "Verify JWT" (a função confere o login sozinha) e publique.
6. **Chaves**: copie a Project URL e a chave *publishable* para `config.js`. Nunca use a chave secreta.
7. **GitHub**: envie os arquivos para um repositório `rumo-r1` e ative Settings → Pages → branch main.
8. No app, em Ajustes, cole o endereço secreto iCal da sua agenda.
