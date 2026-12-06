// Requer backend compilado, Vite na porta 5173, Chrome e Playwright no NODE_PATH.
// Cada execução usa seu próprio SQLite temporário; nunca abre o banco de uso local.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const Database = require("../backend/node_modules/better-sqlite3");
const jwt = require("../backend/node_modules/jsonwebtoken");

const root = path.resolve(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "taskly-stage08-"));
const databasePath = path.join(temp, "test.sqlite");
const evidence = path.join(root, "docs/evidencias/etapa-08");
const origin = "http://localhost:5173", api = "http://localhost:3001";
const secret = crypto.randomBytes(48).toString("hex");
const password = crypto.randomBytes(18).toString("hex");
let server, browser, database, checks = 0;
const journey = [], pageErrors = [], unexpectedConsole = [];

async function assertPortFree() {
  await new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once("error", () => reject(Error("Libere a porta 3001 antes do teste.")));
    socket.listen(3001, () => socket.close(resolve));
  });
}
async function start() {
  await assertPortFree();
  server = spawn(process.execPath, ["dist/server.js"], {
    cwd: path.join(root, "backend"), windowsHide: true,
    env: { ...process.env, DB_PATH: databasePath, JWT_SECRET: secret, FRONTEND_ORIGIN: origin },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.stderr.once("data", data => reject(Error(String(data))));
    server.once("error", reject);
    server.once("exit", code => reject(Error("Backend encerrou: " + code)));
  });
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise(resolve => server.once("exit", resolve));
  server.kill();
  await exited;
}
async function http(context, method, route, status, data) {
  const response = await context.request.fetch(api + route, {
    method, headers: { Origin: origin }, ...(data === undefined ? {} : { data }),
  });
  assert.equal(response.status(), status, method + " " + route + " " + await response.text());
  checks++;
  return status === 204 ? undefined : response.json();
}
function responseFor(page, method, route) {
  return page.waitForResponse(r => r.request().method() === method && r.url() === api + route);
}
async function action(page, method, route, status, callback, record = false) {
  const pending = responseFor(page, method, route);
  await callback();
  const response = await pending;
  assert.equal(response.status(), status, method + " " + route);
  checks++;
  if (record) journey.push({ method, route, status });
  return status === 204 ? undefined : response.json();
}
// Controle de rede apenas no teste: permite observar loading/busy antes da resposta real.
async function hold(page, method, route) {
  let release, entered, handled;
  const gate = new Promise(resolve => { release = resolve; });
  const reached = new Promise(resolve => { entered = resolve; });
  const completed = new Promise(resolve => { handled = resolve; });
  const handler = async request => {
    if (request.request().method() === method) {
      entered();
      await gate;
      await request.continue();
      handled();
    } else {
      await request.continue();
    }
  };
  await page.route(api + route, handler);
  return { reached, release: async () => {
    release();
    await completed;
    await page.unroute(api + route, handler);
  } };
}
async function run() {
  await start();
  database = new Database(databasePath);
  fs.mkdirSync(evidence, { recursive: true });
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => {
    // Respostas negativas e rede desligada são cenários intencionais deste roteiro.
    if (message.type() === "error" && !/Failed to load resource:|net::ERR_|status of (400|401|404|409|500)/.test(message.text()))
      unexpectedConsole.push(message.text());
  });
  const shot = async name => {
    await page.getByRole("heading", { level: 1 }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    return page.screenshot({ path: path.join(evidence, name), fullPage: true });
  };
  const nav = async name => {
    await page.getByRole("navigation").getByRole("link", { name, exact: true }).click();
    await page.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
  };
  const field = name => page.getByLabel(name, { exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const visible = text => page.getByText(text, { exact: true }).waitFor();
  const heading = text => page.getByRole("heading", { name: text, exact: true }).waitFor();
  const countCards = async number => {
    await page.waitForFunction(n => document.querySelectorAll(".activity-item").length === n, number);
  };
  const dashboard = async (pending, completed, overdue) => {
    await nav("Dashboard");
    await page.locator(".summary-item").first().waitFor();
    assert.deepEqual(await page.locator(".summary-item strong").allTextContents(),
      [pending, completed, overdue].map(String));
  };
  async function login(email) {
    await field("E-mail").fill(email);
    await field("Senha").fill(password);
    await action(page, "POST", "/auth/login", 200, () => button("Entrar").click());
    await heading("Dashboard");
  }

  await page.goto(origin + "/atividades");
  await page.waitForURL("**/login");
  await page.getByRole("link", { name: "Criar conta", exact: true }).click();
  await field("Nome").fill("Estudante de teste");
  await field("E-mail").fill("interface@stage08.invalid");
  await field("Senha").fill(password);
  await field("Confirmar senha").fill(password + "x");
  await button("Cadastrar").click();
  await visible("As senhas devem ser iguais.");
  await field("Confirmar senha").fill(password);
  await action(page, "POST", "/auth/register", 201, () => button("Cadastrar").click());
  await page.waitForURL("**/login");
  await field("E-mail").fill("interface@stage08.invalid");
  await field("Senha").fill("senha incorreta");
  await action(page, "POST", "/auth/login", 401, () => button("Entrar").click());
  await page.getByRole("alert").waitFor();
  await login("interface@stage08.invalid");
  assert.ok((await context.cookies()).some(c => c.name === "taskly_session" && c.httpOnly && c.sameSite === "Lax"));
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  const user = await http(context, "GET", "/auth/me", 200);
  console.log("Autenticação e proteção inicial aprovadas.");

  // Componente compartilhado: criar, editar e excluir em ambas as páginas.
  for (const [name, route] of [["Disciplinas", "subjects"], ["Categorias", "categories"]]) {
    await nav(name);
    await field("Nome").fill("Registro temporário");
    await action(page, "POST", "/" + route, 201, () => button("Salvar").click());
    await visible("Registro salvo.");
    const row = page.locator(".subject-item").filter({ hasText: "Registro temporário" });
    await row.getByRole("button", { name: "Editar", exact: true }).click();
    await field("Nome").fill("Registro revisado");
    const records = await http(context, "GET", "/" + route, 200);
    const id = records.find(r => r.name === "Registro temporário").id;
    await action(page, "PATCH", "/" + route + "/" + id, 200, () => button("Salvar").click());
    await heading("Registro revisado");
    await action(page, "DELETE", "/" + route + "/" + id, 204,
      () => page.locator(".subject-item").filter({ hasText: "Registro revisado" })
        .getByRole("button", { name: "Excluir", exact: true }).click());
    await visible("Registro excluído.");
    assert.equal(await page.getByRole("heading", { name: "Registro revisado", exact: true }).count(), 0);
  }
  await nav("Disciplinas");
  await field("Nome").fill("Tecnologia de Construção de Software I");
  await field("Professor").fill("Professor de teste");
  await action(page, "POST", "/subjects", 201, () => button("Salvar").click());
  await visible("Registro salvo.");
  const subject = (await http(context, "GET", "/subjects", 200))[0];
  const category = (await http(context, "GET", "/categories", 200)).find(c => c.name === "Projeto");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 10);
  const dueDate = tomorrow.toISOString().slice(0, 10);
  const data = { title: "Revisão da disciplina", description: "Atividade inicial para consulta.",
    subjectId: subject.id, categoryId: category.id, dueDate, priority: "MEDIUM", status: "PENDING" };
  const initial = await http(context, "POST", "/activities", 201, data);
  console.log("CRUD de disciplinas e categorias aprovado; iniciando jornada de atividades.");
  const overdue = await http(context, "POST", "/activities", 201,
    { ...data, title: "Exercício com prazo encerrado", dueDate: "2020-01-01" });
  await dashboard(2, 0, 1);
  assert.equal(await page.getByRole("link", { name: overdue.title, exact: true }).count(), 0);

  await action(page, "GET", "/activities", 200, () => nav("Atividades"), true);
  await countCards(2);
  await shot("01-consultar-atividades.png");
  await field("Buscar atividade").fill("revisão");
  await countCards(1);
  for (const [label, value] of [["Status", "COMPLETED"], ["Prioridade", "HIGH"]]) {
    await field(label).selectOption(value);
    await visible("Nenhuma atividade encontrada.");
    await field(label).selectOption("all");
  }
  await field("Disciplina").selectOption(String(subject.id));
  await field("Categoria").selectOption(String(category.id));
  await countCards(1);
  await button("Limpar filtros").click();
  await countCards(2);
  await action(page, "GET", "/activities/" + initial.id, 200,
    () => page.getByRole("link", { name: initial.title, exact: true }).click(), true);
  await visible("Nenhuma subtarefa cadastrada.");
  await shot("02-visualizar-atividade.png");
  await nav("Atividades");
  await page.getByRole("link", { name: "Nova atividade", exact: true }).click();
  await button("Salvar atividade").click();
  assert.equal(await page.locator(".field-error").count(), 4);
  assert.equal(await field("Título").getAttribute("aria-invalid"), "true");
  await shot("11-formulario-invalido.png");
  await nav("Atividades");
  await page.getByRole("link", { name: "Nova atividade", exact: true }).click();
  await field("Título").fill("Projeto de React e TypeScript");
  await field("Disciplina").selectOption(String(subject.id));
  await field("Categoria").selectOption(String(category.id));
  await field("Descrição").fill("Demonstrar a integração entre React e API REST.");
  await field("Prazo").fill(dueDate);
  await field("Prioridade").selectOption("HIGH");
  await shot("03-criar-atividade.png");
  const posting = await hold(page, "POST", "/activities");
  const createdResponse = responseFor(page, "POST", "/activities");
  await button("Salvar atividade").click();
  await posting.reached;
  assert.ok(await button("Salvando...").isDisabled());
  assert.ok(await field("Título").isDisabled());
  await posting.release();
  const createdHttp = await createdResponse;
  assert.equal(createdHttp.status(), 201);
  checks++;
  journey.push({ method: "POST", route: "/activities", status: 201 });
  const created = await createdHttp.json();
  await page.getByRole("link", { name: "Ver detalhes", exact: true }).waitFor();
  await shot("04-criacao-sucesso.png");
  assert.equal(database.prepare("SELECT title FROM activities WHERE id=?").get(created.id).title, created.title);
  await nav("Atividades");
  await heading(created.title);
  await dashboard(3, 0, 1);
  await nav("Atividades");
  await page.locator(".activity-item").filter({ hasText: created.title })
    .getByRole("link", { name: "Editar", exact: true }).click();
  await field("Título").fill("Projeto final de React e TypeScript");
  await field("Status").selectOption("COMPLETED");
  await shot("05-editar-atividade.png");
  await action(page, "PATCH", "/activities/" + created.id, 200, () => button("Salvar atividade").click(), true);
  await page.getByRole("link", { name: "Ver detalhes", exact: true }).click();
  await heading("Projeto final de React e TypeScript");
  await visible("Concluída");
  await shot("06-edicao-atualizada.png");
  assert.equal(database.prepare("SELECT status FROM activities WHERE id=?").get(created.id).status, "COMPLETED");

  await field("Título da subtarefa").fill("Revisar componentes");
  await action(page, "POST", "/activities/" + created.id + "/subtasks", 201, () => button("Adicionar subtarefa").click());
  await visible("Subtarefa adicionada.");
  await page.getByRole("checkbox").click();
  await visible("Subtarefa atualizada.");
  assert.ok(await page.getByRole("checkbox").isChecked());
  await button("Excluir subtarefa").click();
  await visible("Subtarefa excluída.");
  await visible("Nenhuma subtarefa cadastrada.");
  // Falha de escrita após sucesso anterior: não pode deixar a confirmação antiga.
  const failSub = request => request.fulfill({ status: 500, contentType: "application/json",
    body: JSON.stringify({ error: "Falha de teste ao salvar subtarefa." }) });
  await page.route(api + "/activities/" + created.id + "/subtasks", failSub);
  await field("Título da subtarefa").fill("Não será salva");
  await button("Adicionar subtarefa").click();
  await visible("Falha de teste ao salvar subtarefa.");
  assert.equal(await page.locator(".form-success").count(), 0);
  await page.unroute(api + "/activities/" + created.id + "/subtasks", failSub);
  await nav("Atividades");
  await heading("Projeto final de React e TypeScript");
  await dashboard(2, 1, 1);
  await nav("Atividades");
  await page.getByRole("link", { name: "Projeto final de React e TypeScript", exact: true }).click();
  await button("Excluir atividade").waitFor();
  const deleting = await hold(page, "DELETE", "/activities/" + created.id);
  const deletedResponse = responseFor(page, "DELETE", "/activities/" + created.id);
  await button("Excluir atividade").click();
  await deleting.reached;
  await visible("Processando operação...");
  assert.ok(await button("Excluir atividade").isDisabled());
  await shot("07-excluir-atividade.png");
  await deleting.release();
  assert.equal((await deletedResponse).status(), 204);
  checks++;
  journey.push({ method: "DELETE", route: "/activities/" + created.id, status: 204 });
  await page.waitForURL("**/atividades");
  await countCards(2);
  assert.equal(await page.getByRole("link", { name: "Projeto final de React e TypeScript", exact: true }).count(), 0);
  await shot("08-listagem-apos-exclusao.png");
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM activities WHERE id=?").get(created.id).n, 0);
  await http(context, "GET", "/activities/" + created.id, 404);
  await dashboard(2, 0, 1);
  console.log("Jornada real pela interface:", JSON.stringify(journey));

  // Erros de vínculo e falha na atualização da lista do ReferenceManager.
  for (const name of ["Disciplinas", "Categorias"]) {
    await nav(name);
    const row = page.locator(".subject-item").filter({ hasText: name === "Disciplinas" ? subject.name : category.name });
    await row.getByRole("button", { name: "Excluir", exact: true }).click();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.locator(".form-success").count(), 0);
    assert.ok(await row.isVisible());
  }
  await nav("Disciplinas");
  await heading(subject.name);
  const failList = request => request.request().method() === "GET"
    ? request.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Falha de teste ao consultar disciplinas."}' })
    : request.continue();
  await page.route(api + "/subjects", failList);
  await field("Nome").fill("Registro salvo com consulta posterior indisponível");
  await button("Salvar").click();
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).waitFor();
  assert.equal(await page.locator(".form-success").count(), 0);
  assert.equal(await page.getByText("Nenhum registro cadastrado.", { exact: true }).count(), 0);
  await page.unroute(api + "/subjects", failList);
  await button("Tentar novamente").click();
  await heading("Registro salvo com consulta posterior indisponível");

  // Mudança de parâmetro sem recarregar a página: reproduz o formulário antigo.
  const changeRoute = route => page.evaluate(route => {
    history.pushState({}, "", route);
    dispatchEvent(new PopStateEvent("popstate"));
  }, route);
  await page.goto(origin + "/atividades/" + initial.id + "/editar");
  await field("Título").waitFor();
  assert.equal(await field("Título").inputValue(), initial.title);
  await changeRoute("/atividades/" + overdue.id + "/editar");
  await page.waitForFunction(title => document.querySelector("#title")?.value === title, overdue.title);
  await changeRoute("/atividades/nova");
  await page.waitForFunction(() => document.querySelector("#title")?.value === "");
  await changeRoute("/atividades/999999/editar");
  await page.getByRole("alert").waitFor();
  assert.equal(await field("Título").count(), 0);
  await changeRoute("/atividades/" + initial.id);
  await heading(initial.title);
  await changeRoute("/atividades/" + overdue.id);
  await heading(overdue.title);
  assert.equal(await page.getByRole("link", { name: initial.title, exact: true }).count(), 0);
  await changeRoute("/atividades/999999");
  await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".activity-item").count(), 0);

  // Respostas negativas de escrita são simuladas só no navegador de teste.
  // O banco e as consultas seguintes precisam continuar refletindo o registro real.
  const failWrite = route => route.request().method() === "GET"
    ? route.continue()
    : route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Falha de teste na escrita."}' });
  await changeRoute("/atividades/" + initial.id + "/editar");
  await field("Título").waitFor();
  await page.route(api + "/activities/" + initial.id, failWrite);
  await field("Título").fill("Esta alteração deve falhar");
  await button("Salvar atividade").click();
  await visible("Falha de teste na escrita.");
  assert.equal(await page.locator(".form-success").count(), 0);
  assert.equal(database.prepare("SELECT title FROM activities WHERE id=?").get(initial.id).title, initial.title);
  await page.unroute(api + "/activities/" + initial.id, failWrite);
  await changeRoute("/atividades/" + initial.id);
  await heading(initial.title);
  await page.route(api + "/activities/" + initial.id, failWrite);
  await button("Excluir atividade").click();
  await visible("Falha de teste na escrita.");
  assert.ok(await button("Excluir atividade").isEnabled());
  assert.ok(database.prepare("SELECT id FROM activities WHERE id=?").get(initial.id));
  await page.unroute(api + "/activities/" + initial.id, failWrite);
  await changeRoute("/atividades/nova");
  await field("Título").fill("Este cadastro deve falhar");
  await field("Disciplina").selectOption(String(subject.id));
  await field("Categoria").selectOption(String(category.id));
  await field("Prazo").fill(dueDate);
  await page.route(api + "/activities", failWrite);
  await button("Salvar atividade").click();
  await visible("Falha de teste na escrita.");
  assert.equal(await page.locator(".form-success").count(), 0);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM activities").get().n, 2);
  await page.unroute(api + "/activities", failWrite);

  await nav("Dashboard");
  const loading = await hold(page, "GET", "/activities");
  await nav("Atividades");
  await loading.reached;
  await visible("Carregando atividades...");
  await shot("09-carregamento.png");
  await loading.release();
  await countCards(2);
  await stop();
  await nav("Dashboard");
  await page.getByRole("alert").waitFor();
  await nav("Atividades");
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByText("Nenhuma atividade encontrada.", { exact: true }).count(), 0);
  await shot("10-erro-comunicacao.png");
  await start();
  await button("Tentar novamente").click();
  await heading(initial.title);
  assert.equal((await http(context, "GET", "/activities/" + initial.id, 200)).title, initial.title);

  // Todas as telas existentes nas três dimensões, após os dados carregarem.
  for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const route of ["/", "/atividades", "/disciplinas", "/categorias", "/atividades/nova",
      "/atividades/" + initial.id, "/atividades/" + initial.id + "/editar"]) {
      await page.goto(origin + route);
      await page.locator("main h1").waitFor();
      await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')]
        .some(el => /Carregando/.test(el.textContent)));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "Overflow: " + route + " " + size.width);
    }
    if (size.width === 390) await shot("12-responsividade-mobile.png");
    const publicPage = await context.browser().newPage({ viewport: size });
    for (const route of ["/login", "/cadastro"]) {
      await publicPage.goto(origin + route);
      await publicPage.locator("form").waitFor();
      assert.ok(await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route);
    }
    await publicPage.close();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await context.addCookies([{
    name: "taskly_session",
    value: jwt.sign({}, secret, { subject: String(user.id), issuer: "taskly", algorithm: "HS256", expiresIn: -1 }),
    url: origin, httpOnly: true, sameSite: "Lax",
  }]);
  const expired = responseFor(page, "GET", "/activities");
  await page.getByRole("navigation").getByRole("link", { name: "Atividades", exact: true }).click();
  assert.equal((await expired).status(), 401);
  checks++;
  await page.waitForURL("**/login");
  // A mesma interface, após expirar a sessão, não deve expor dados da conta anterior.
  assert.equal(await page.locator(".activity-item").count(), 0);
  const second = await browser.newContext();
  await http(second, "POST", "/auth/register", 201, { name: "Segundo estudante", email: "outro@stage08.invalid", password });
  await second.close();
  await login("outro@stage08.invalid");
  await nav("Atividades");
  await visible("Nenhuma atividade encontrada.");
  assert.deepEqual(await http(context, "GET", "/activities", 200), []);
  await http(context, "GET", "/activities/" + initial.id, 404);
  await http(context, "PATCH", "/activities/" + initial.id, 404, { status: "COMPLETED" });
  await http(context, "DELETE", "/activities/" + initial.id, 404);
  await button("Sair").click();
  await page.waitForURL("**/login");
  await login("interface@stage08.invalid");
  await nav("Atividades");
  await countCards(2);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM activities WHERE user_id=?").get(user.id).n, 2);
  await button("Sair").click();
  await page.waitForURL("**/login");
  await page.goto(origin + "/disciplinas");
  await page.waitForURL("**/login");
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(unexpectedConsole, []);
  console.log("Etapa 08: " + checks + " respostas HTTP verificadas; CRUD UI, estado, erros, autenticação, isolamento, reinício e 27 verificações de viewport aprovados.");
  console.log("Chrome: nenhum erro JavaScript ou console inesperado. Capturas reais: 12.");
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (database) database.close();
  await stop();
  // Somente o diretório criado por mkdtemp nesta execução.
  fs.rmSync(temp, { recursive: true, force: true });
});
