# Taskly — Etapa 08: Aplicação com Framework Front-end

## 1. Objetivo

Consolidar a interface React do Taskly e comprovar a jornada Consultar → Visualizar → Criar → Editar → Excluir utilizando a API Express e a persistência SQLite. O foco é demonstrar componentes, comunicação, estado, integração, formulários e atualização da interface com código compreensível para apresentação acadêmica.

## 2. Evolução do Taskly

| Etapa | Entrega incremental |
| --- | --- |
| 01 | Proposta, especificação e arquitetura inicial. |
| 02 | Protótipo estrutural com HTML semântico no React. |
| 03 | CSS e responsividade. |
| 04 | Interatividade, pesquisa, filtros e validação. |
| 05 | Modularização e comunicação assíncrona com JSON Server. |
| 06 | API REST própria com Express e dados em memória. |
| 07 | SQLite, cinco tabelas relacionadas, autenticação e CRUD persistente. |
| 08 | Consolidação da interface React, correções de estado e comprovação da jornada completa. |

As funcionalidades persistentes já existiam na Etapa 07. Esta entrega preserva a base, as telas e as tags anteriores. O JSON Server e os exemplos antigos permanecem no histórico; os recursos atuais consultam a API própria.

## 3. Escolha do React

React é uma biblioteca para construir interfaces a partir de componentes. Foi escolhido para praticar React e TypeScript, organizar a interface e reutilizar estruturas com responsabilidades claras. JSX permite descrever a interface dentro do código; neste projeto, os arquivos TSX também têm verificação de tipos do TypeScript.

A renderização é declarativa: o componente descreve o que apresentar para seus dados atuais. Quando o estado muda, o React renderiza novamente o componente e atualiza a interface. Não é necessário alterar manualmente o HTML para inserir cada atividade.

React Router organiza as rotas. Fetch realiza as requisições HTTP. Não foram adicionadas bibliotecas de estado, formulários, estilos ou comunicação.

## 4. Organização dos componentes

| Arquivo | Responsabilidade |
| --- | --- |
| `App.tsx` | Consultar sessão, manter usuário autenticado e proteger rotas. |
| `components/AppLayout.tsx` | Cabeçalho, navegação, usuário, logout, conteúdo pelo Outlet e rodapé. |
| `components/ActivityCard.tsx` | Apresentar uma atividade, seus rótulos e links opcionais. |
| `components/ReferenceManager.tsx` | Compartilhar formulário, listagem e CRUD de disciplinas e categorias. |
| `pages/DashboardPage.tsx` | Consultar atividades e calcular indicadores e próximos prazos. |
| `pages/ActivitiesPage.tsx` | Listar atividades, pesquisar e combinar quatro filtros locais. |
| `pages/ActivityFormPage.tsx` | Criar e editar usando o mesmo formulário. |
| `pages/ActivityDetailsPage.tsx` | Consultar atividade, gerenciar subtarefas e excluir atividade. |
| `pages/SubjectsPage.tsx`, `pages/CategoriesPage.tsx` | Configurar o ReferenceManager. |
| `pages/LoginPage.tsx`, `pages/RegisterPage.tsx` | Capturar credenciais, validar e informar o resultado. |

Os caminhos acima são relativos a `frontend/src/`. Os tipos do domínio estão em `frontend/src/types/domain.ts`. Serviços separam comunicação HTTP da renderização. Não foi necessário criar novos componentes ou telas.

## 5. Reutilização

O ActivityCard é usado no Dashboard, na lista e nos detalhes. O objeto recebido por props determina o conteúdo. O código real do Dashboard inclui:

```tsx
<ActivityCard activity={a} key={a.id} />
```

Na listagem, o mesmo componente oferece links adicionais:

```tsx
<ActivityCard activity={activity} key={activity.id} showActions />
```

ReferenceManager reaproveita estados, formulário, consulta, criação, edição, exclusão e mensagens. As páginas reais o configuram assim:

```tsx
return <ReferenceManager kind="subjects" />;
```

```tsx
return <ReferenceManager kind="categories" />;
```

A prop `kind` determina o serviço, os textos e a presença do campo Professor e das contagens de atividades. Isso evita duplicar duas páginas com comportamento semelhante.

## 6. Comunicação entre componentes

Props transmitem dados do pai para o filho. Callbacks são funções passadas por props para o filho comunicar um resultado. No App, o login recebe a função que altera o usuário:

```tsx
<LoginPage onLogin={setUser} />
```

LoginPage chama `onLogin` com o usuário retornado pela API. App renderiza as rotas protegidas e passa o usuário ao layout:

```tsx
<AppLayout user={user} onLogout={() => setUser(null)} />
```

O layout solicita logout ao backend e chama o callback somente após sucesso. Assim, a tela pública reaparece e o conteúdo da sessão anterior é desmontado. ActivityCard recebe dados de apresentação por `activity`; ReferenceManager recebe sua configuração por `kind`. Não há necessidade de um gerenciador global de estado.

## 7. Gerenciamento de estado

`useState` mantém valores entre renderizações. `useEffect` executa consultas após a montagem ou mudança das dependências. Por exemplo, em ActivitiesPage:

```tsx
const [activities, setActivities] = useState<Activity[]>([]);
```

A consulta atualiza o estado:

```tsx
setActivities(loadedActivities);
```

Essa alteração provoca renderização da lista com os dados recebidos. O efeito inicial chama `loadActivities()`.

| Estado | Local e finalidade |
| --- | --- |
| Usuário e verificação inicial | App: liberar as rotas após `me()`. |
| Atividades, disciplinas e categorias | ActivitiesPage: dados consultados para listagem e filtros. |
| Pesquisa e quatro filtros | ActivitiesPage: controles alterados por `onChange`. |
| Indicadores | Dashboard: calculados a partir das atividades, sem estado duplicado. |
| Atividade e opções do formulário | ActivityFormPage: dados iniciais da edição e relações disponíveis. |
| Campos de disciplina/categoria | ReferenceManager: estados controlados `name` e `professor`. |
| Subtarefas e seu título | ActivityDetailsPage: lista e entrada do formulário. |
| Carregamento, envio, erro e sucesso | Páginas: mostrar a situação real de cada operação. |

O formulário de atividade usa campos com `defaultValue` e leitura por FormData. A chave baseada em `location.pathname` no App remonta formulário e detalhes quando o registro muda. Isso reinicia seus estados e impede que valores ou erros do ID anterior sejam apresentados em outro registro.

## 8. Integração com a API

```text
Interface React → evento → service → Fetch API → Express → SQLite
Interface atualizada ← estado React ← resposta HTTP/JSON ← API
```

Fetch é a API do navegador para requisições HTTP assíncronas. Os módulos `authService`, `activityService`, `subjectService`, `categoryService` e `subtaskService` usam `services/api.ts`. Este concentra a URL, credenciais e erros:

```tsx
credentials: "include"
```

O navegador envia o cookie de sessão HttpOnly; o JavaScript não lê o JWT. Senhas e tokens não são armazenados em localStorage. As escritas usam JSON. O backend valida sessão, origem e proprietário antes de consultar ou alterar o SQLite. HTTP 204 não exige leitura de corpo JSON.

`frontend/src/data/mockData.ts` ainda contém exemplos históricos e rótulos. O ActivityCard importa somente `priorityLabels` e `statusLabels`; os arrays demonstrativos não alimentam as consultas atuais. A arquitetura documentada em [arquitetura.md](arquitetura.md) continua válida, sem mudança de camadas ou de esquema nesta entrega.

## 9. Formulários

Login, Cadastro e Atividade capturam os dados por FormData no evento `onSubmit`. Disciplinas, Categorias e Subtarefas também usam estados controlados por `onChange`.

- Login: e-mail e senha obrigatórios, erro de credenciais e indicação de envio.
- Cadastro: nome, e-mail, senha mínima e confirmação; senhas diferentes são rejeitadas antes da requisição.
- Atividade: título, disciplina, categoria e prazo obrigatórios; erros por campo com `aria-invalid` e `aria-describedby`. Descrição, prioridade e status completam o corpo.
- Disciplinas e categorias: nome obrigatório; professor disponível para disciplina. Validação do servidor permanece necessária.
- Subtarefas: título obrigatório, criação, conclusão e exclusão.

Labels estão associados aos campos. Mensagens usam `role="alert"` para erro e `role="status"` para acompanhamento. Estados `busy` bloqueiam botões durante a escrita; os campos de atividade e dos registros compartilhados também são desabilitados. Guardas no início dos handlers evitam novo processamento durante o envio. Os dados só são confirmados após resposta bem-sucedida.

## 10. Atualização após CRUD

| Recurso | Estratégia existente e revisada |
| --- | --- |
| Criar atividade | POST devolve o registro; `setActivity` e `setSuccess` apresentam confirmação e link para detalhes. Lista e Dashboard consultam a API ao serem acessados. |
| Editar atividade | PATCH devolve dados atuais; confirmação é exibida. Detalhes e listagem consultam o registro persistido na navegação. |
| Excluir atividade | Aguarda DELETE 204 e navega para a listagem, que faz uma nova consulta. |
| Disciplina/categoria | Aguarda escrita e `load()`, que chama o serviço de consulta e atualiza `items`. Sucesso depende também dessa atualização. |
| Subtarefas | Aguarda POST/PATCH/DELETE e consulta novamente as subtarefas; `setSubtasks` atualiza a lista. |

O Dashboard calcula pendentes, concluídas, atrasadas e cinco pendências futuras mais próximas. Ao ser acessado após CRUD, recebe os valores atuais do usuário.

Não é necessário atualizar manualmente o navegador. Não é usado `window.location.reload()` após CRUD. O redirecionamento completo para login em HTTP 401, já existente, atende à expiração da sessão.

## 11. Jornada completa

A jornada foi executada no Chrome pela interface React, autenticada, com um SQLite temporário e o backend real.

| Operação | Ação na interface | Endpoint | Resultado verificado |
| --- | --- | --- | --- |
| Consultar | Abrir Atividades | GET /activities | 200; lista, pesquisa e filtros atualizados. |
| Visualizar | Abrir atividade existente | GET /activities/:id | 200; dados completos e seção de subtarefas. |
| Criar | Salvar “Projeto de React e TypeScript” | POST /activities | 201; confirmação, listagem e linha no SQLite. |
| Editar | Alterar título para “Projeto final de React e TypeScript” e status para Concluída | PATCH /activities/:id | 200; confirmação, detalhes, lista e status no SQLite. |
| Excluir | Usar Excluir atividade | DELETE /activities/:id | 204; retorno à lista, ausência do item e da linha no SQLite. |

Após a exclusão, GET individual retornou 404. O teste também verificou os indicadores do Dashboard antes da criação, após criar, após concluir e após excluir. Os registros pertenciam exclusivamente à base descartável do teste.

## 12. Justificativa das alterações na interface

As oito páginas da Etapa 07 foram preservadas. Dashboard, Atividades, Disciplinas e Categorias mantêm identidade visual, rotas e organização. Nenhuma tela ou componente foi criado.

| Situação identificada | Correção na Etapa 08 | Motivo |
| --- | --- | --- |
| Formulários e detalhes podiam reaproveitar estado ao mudar o ID. | App usa `key={location.pathname}` nesses componentes. | Evitar exibir dados ou erros de outra atividade. |
| ReferenceManager capturava falha da consulta sem propagá-la. | Estado específico de erro de carga e propagação para o handler; sucesso somente após nova consulta concluída. | Impedir falso sucesso e diferenciar erro de lista vazia. |
| Consulta de disciplinas/categorias sem recuperação local. | Botão Tentar novamente no estado de erro. | Permitir recuperar comunicação sem atualizar toda a página. |
| Confirmação anterior de subtarefa podia permanecer durante uma nova falha. | Limpeza do sucesso no início de adicionar/excluir. | Não apresentar sucesso antigo como resultado da operação que falhou. |
| Escritas precisavam de bloqueio e indicação consistentes. | Guardas `busy`, campos e ações bloqueados, texto de processamento e Saindo no logout. | Evitar edição concorrente durante envio e comunicar andamento. |
| Rodapé indicava a etapa anterior. | Identificação da Etapa 08. | Manter o estado acadêmico visível correto. |

ActivityCard, serviços, CSS, Dashboard e filtros já atendiam ao escopo e foram mantidos. O fluxo de autenticação e o banco não foram reimplementados.

A auditoria npm encontrou dois avisos relacionados ao React Router. O lockfile foi atualizado de 7.18.3 para 7.18.7 dentro da faixa já declarada, incluindo sua dependência transitiva compatível. O resultado final da auditoria é zero vulnerabilidades nos dois pacotes. Nenhuma dependência nova foi adicionada.

## 13. Testes e evidências

Validação executada em 05/12/2026, com Node.js 24.3.0, Chrome e Playwright disponibilizado pelo ambiente de desenvolvimento. O Playwright é ferramenta de teste; não é dependência de execução do Taskly.

### Matriz dos nove requisitos

| Requisito | Implementação | Arquivo ou componente | Evidência |
| --- | --- | --- | --- |
| Componentização | Layout, apresentação, páginas e serviços separados. | AppLayout, ActivityCard, pages/ | Inspeção e navegação das telas no teste. |
| Reutilização | Card em três páginas e gerenciador em duas. | ActivityCard, ReferenceManager | Jornada e CRUD de disciplina/categoria. |
| Comunicação | Props e callbacks de autenticação. | App, LoginPage, AppLayout | Cadastro, login, troca de usuário e logout. |
| Gerenciamento de estado | useState, useEffect e valores derivados. | App e pages/ | Listas, filtros, indicadores e troca de ID. |
| API própria | Fetch com cookie, Express e SQLite. | services/ | Códigos HTTP e conferência do banco temporário. |
| Carregamento | Loading, busy e ações bloqueadas. | Páginas e formulários | Capturas 07 e 09; bloqueio durante POST. |
| Erros | Mensagens e recuperação sem falso estado vazio. | ReferenceManager, páginas, api.ts | Capturas 10 e 11; falhas de escrita e sessão. |
| Formulários | Labels, FormData, validação e feedback. | Login, Cadastro, Atividade, ReferenceManager, Detalhes | Capturas 03, 04, 05 e 11. |
| Atualização CRUD | Novas consultas, estados e navegação. | Formulário, Detalhes, ReferenceManager | Jornada 01 a 08, subtarefas e Dashboard. |

### Resultados

- Backend e frontend: `npm install`, `npm run typecheck`, `npm run build` e `npm audit` aprovados; auditorias finais sem vulnerabilidades.
- `tests/stage07.cjs`: regressão aprovada, 82 respostas HTTP diretas, além dos fluxos no Chrome, persistência e coleção Postman executada por HTTP.
- `tests/stage08.cjs`: 33 respostas HTTP verificadas explicitamente, além das requisições adicionais da interface. Jornada completa, CRUD dos registros compartilhados e subtarefas, pesquisa, quatro filtros, indicadores, estado vazio e formulário inválido aprovados.
- Proteção de rotas, cadastro, login válido/inválido, logout e troca de usuário aprovados. Cookie HttpOnly e ausência de tokens no localStorage verificados. Um JWT de teste realmente expirado foi enviado pelo navegador: a API retornou 401 e a interface redirecionou para login.
- API realmente desligada: erro visível, sem confundir com lista vazia; reinício e nova tentativa recuperam os registros persistidos. O mesmo banco temporário é usado antes/depois do reinício.
- Falhas HTTP 500 de POST/PATCH/DELETE e atualização de listas são controladas exclusivamente no navegador de teste; a interface não apresenta confirmação indevida nem altera o registro persistido.
- Troca de ID em edição/detalhes e transição para criação verificadas sem recarga completa, inclusive após 404.
- Nove rotas, incluindo criação/edição e as duas públicas, em 1440×900, 768×1024 e 390×844: 27 combinações sem overflow horizontal.
- Nenhum erro JavaScript ou de console inesperado no Chrome observado pelo teste. Falhas de rede e respostas negativas provocadas são esperadas.
- Banco de uso local e esquema comparados por SHA-256 antes/depois; preservados. Testes criam e removem somente seu diretório temporário.

As 12 capturas reais estão em [evidencias/etapa-08](evidencias/etapa-08/). A descrição individual está em [evidencias.md](evidencias.md#etapa-08--aplicação-com-framework-front-end). Para capturar loading e exclusão pendente, o teste retém temporariamente a requisição e depois a envia à API real. Não há atraso permanente na aplicação nem edição das imagens.

O único ajuste no teste histórico foi aceitar `TASKLY_EVIDENCE_DIR`, preservando por padrão seu comportamento. Isso permite repetir a Etapa 07 sem sobrescrever suas imagens versionadas. Seus cenários e assertivas permanecem intactos.

## 14. Instruções de execução

Pré-requisito: Node.js 22.12 ou superior. Execute os comandos a partir da raiz do repositório, em dois terminais.

Terminal 1:

```powershell
cd backend
npm install
# Somente na primeira configuração; preserve um .env existente.
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Copie o valor gerado para `JWT_SECRET` em `.env`. Mantenha `FRONTEND_ORIGIN=http://localhost:5173` e `DB_PATH=data/taskly.sqlite`.

```powershell
npm run db:init
npm run dev
```

Terminal 2, começando na raiz:

```powershell
cd frontend
npm install
npm run dev
```

Acesse [Taskly local](http://localhost:5173), crie sua conta e entre. A API usa a porta 3001. Não execute JSON Server simultaneamente. A raiz não tem package.json; execute npm nas pastas backend e frontend.

Para repetir a validação técnica, execute em cada pasta:

```powershell
npm run typecheck
npm run build
npm audit
```

Para o teste de interface, deixe o Vite ativo, compile o backend e libere a porta 3001. Na raiz, com Chrome e Playwright disponível na resolução de módulos do Node:

```powershell
node tests/stage08.cjs
```

Se Playwright estiver instalado em uma pasta de ferramentas separada, configure `NODE_PATH` para o respectivo `node_modules`. Opcionalmente, `CHROME_PATH` aponta para outro executável Chrome. O script inicia e encerra seu próprio backend com SQLite e segredo temporários; não use o backend normal em paralelo. As capturas da Etapa 08 são regeneradas.

Para a regressão histórica, nas mesmas condições:

```powershell
$env:TASKLY_EVIDENCE_DIR = Join-Path ([IO.Path]::GetTempPath()) ('taskly-regressao-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $env:TASKLY_EVIDENCE_DIR | Out-Null
node tests/stage07.cjs
```

## 15. Limitações

Aplicação acadêmica local, sem preparação para produção. Mantém as limitações da Etapa 07: ausência de recuperação de senha, OAuth, anexos, notificações e organizações; título de subtarefa editável somente pela API; logout remove o cookie sem revogar cópias de JWT antes de expirar.

As páginas recarregam seus dados ao serem acessadas e não sincronizam automaticamente alterações de outra aba. Se uma escrita for persistida e a consulta seguinte falhar, a interface informa o erro e permite consultar novamente; não existe transação entre uma escrita e a leitura HTTP posterior.

Não foram adicionados lint, gerenciador global de estado ou framework de testes ao projeto. O teste gráfico depende de Chrome/Playwright no ambiente e não substitui uma auditoria completa de acessibilidade ou segurança. A arquitetura e as cinco tabelas permanecem as mesmas.
