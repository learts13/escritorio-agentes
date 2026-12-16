// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
// Da raiz, com Playwright e Chromium disponíveis: node ferramentas/checar_acoes_bots.mjs
// O navegador usa a tela e a Ponte reais com uma rede isolada. Sem token ou bots reais.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const sintese = "Verificar — Testar antes de publicar.\nAvançar se — Testes concluídos.\nAdiar se — Falha crítica.\nA definir — Quem decide?";
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM });
const html = readFileSync("static/index.html", "utf8").replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "");
try {
  for (const [width, height] of [[1440, 900], [390, 844], [360, 780]]) {
    const p = await navegador.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    p.setDefaultTimeout(3500);
    const erros = [], pedidos = [];
    let decidir = true;
    p.on("pageerror", e => erros.push(e.message));
    await p.route("**/*", r => {
      const u = new URL(r.request().url()), path = "static" + u.pathname;
      if (u.hostname !== "teste.local") return r.abort();
      if (u.pathname === "/api/ponte") return r.fulfill({ json: { decidir, ativo: false } });
      if (u.pathname === "/index.html") return r.fulfill({ contentType: "text/html", body: html });
      return statSync(path, { throwIfNoEntry: false })?.isFile() ? r.fulfill({ path }) : r.abort();
    });
    const maus = "M".repeat(26), open = "O".repeat(26);
    let consultas = 0, preparos = 0;
    await p.routeWebSocket("ws://127.0.0.1:47820/ws", ws => ws.onMessage(dados => {
      const cmd = JSON.parse(dados);
      if (!cmd.tipo.startsWith("bots_")) return;
      pedidos.push(cmd);
      const responder = (estado, extra = {}) => ws.send(JSON.stringify({ v: 1, tipo: "bots_resultado", id: cmd.id, estado, ...extra }));
      if (cmd.tipo === "bots_preparar") {
        responder("preparando");
        if (++preparos === 1) return;
        return responder("preparado");
      }
      if (cmd.tipo === "bots_perfil") return responder("perfil", { texto: "Lia · codex / Bento · claude" });
      if (cmd.tipo === "bots_debater" || cmd.tipo === "bots_externo") {
        responder("proposta", { texto: "Uma prévia limitada. Envie o convite ao grupo de teste e registre quem conseguiu abrir o link." });
        if (cmd.texto === "cancelar") return;
        responder("contraponto", { texto: cmd.texto === "ponte antiga" ? "Validar <img src=x> no convite." : "E se o convite não chegar a todos?" });
        if (cmd.acao === "duas_rodadas" && cmd.texto !== "ponte antiga") {
          responder("replica", { texto: "Vou conferir os convites e pedir a cada pessoa que confirme o acesso." });
          if (cmd.texto === "parar na réplica") return;
          responder("revisao", { texto: "Confira também os links em uma janela sem sessão iniciada." });
        }
        return responder("sintese", { texto: sintese });
      }
      if (cmd.tipo === "bots_listar") return responder("pronto", { destinos: [
        { provedor: "MausBot", nome: "Pesquisa", id: maus }, { provedor: "OpenBot", nome: "Triagem", id: open }
      ] });
      if (cmd.texto === "cair") return ws.close();
      if (cmd.acao === open) return responder(cmd.texto === "duplicada" ? "duplicado" : "recebido");
      if (cmd.tipo === "bots_nova") return responder("nova");
      if (cmd.tipo === "bots_enviar") return responder("working");
      if (!consultas++) return responder("needs_approval");
      responder("resposta", { texto: "Recebi <img src=x>" });
    }));
    await p.goto("https://teste.local/index.html");
    await p.evaluate(() => {
      document.documentElement.classList.remove("acesso-coberto");
      window.Andar = { geracao: 1, com: x => x };
      window.AcessoSessao = { paginaAtiva: () => true, ponteDireta: () => true, ponteToken: () => "a".repeat(64), guardarPonte() {} };
    });
    for (const js of ["avatar", "sprites", "ponte", "acoes_bots", "sala_mesa", "debate", "mesa"]) await p.addScriptTag({ path: "static/" + js + ".js" });
    await p.waitForFunction(() => Ponte.situacao() === "ligada");
    await p.evaluate(() => document.getElementById("abrir-acoes-bots").click());
    const alvo = p.locator("#bots-alvo"), campo = p.locator("#bots-texto"), log = p.locator("#bots-historico");
    const estado = texto => p.locator("#bots-estado").filter({ hasText: texto }).waitFor();
    const enviar = async texto => { await campo.fill(texto); await p.click("#bots-enviar"); };
    await alvo.selectOption(maus);
    await campo.fill("rascunho");
    await alvo.selectOption(open);
    assert.equal(await campo.inputValue(), "");
    if (process.argv[2] && width === 1440) {
      await campo.fill("Organizar a fila de testes do aplicativo.");
      await p.locator("#dlg-bots").screenshot({ path: process.argv[2] + "/openbot.png" });
    }
    await enviar("tarefa");
    await estado("recebeu o evento");
    await enviar("duplicada");
    await estado("já recebeu");
    await alvo.selectOption(maus);
    assert.equal(await campo.inputValue(), "rascunho");
    if (process.argv[2] && width === 1440) {
      await campo.fill("Quais cenários de login devemos testar?");
      await p.locator("#dlg-bots").screenshot({ path: process.argv[2] + "/mausbot.png" });
    }
    await enviar("pesquisa");
    await estado("trabalhando");
    await p.click("#bots-consultar");
    await estado("para aprovar");
    await p.click("#bots-consultar");
    await estado("Resposta recebida");
    assert.match(await log.textContent(), /Recebi <img src=x>/);
    assert.equal(await log.locator("img").count(), 0);
    assert.ok(!/tarefa/.test(await log.textContent()));
    assert.ok(await p.locator("#dlg-bots").evaluate(d => d.scrollWidth <= d.clientWidth));
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/bots-" + width + ".png" });
    await p.click("#bots-nova");
    await estado("outra conversa");
    assert.equal(await log.textContent(), "");
    await enviar("cair");
    await estado("confirmar a entrega");
    await p.click("#bots-reler");
    await alvo.selectOption(open);
    decidir = false;
    await enviar("proibido");
    await estado("permissão");
    assert.deepEqual(pedidos.filter(c => c.tipo === "bots_enviar").map(c => c.texto), ["tarefa", "duplicada", "pesquisa", "cair"]);
    decidir = true;
    await p.click("#bots-fechar");
    // A ata local não precisa da ponte e não envia título, outras notas nem responsáveis.
    const abrirMesa = () => p.evaluate(() => document.getElementById("mesa-agenda").click());
    const registro = p.locator("#mesa-texto"), lista = p.locator("#mesa-lista");
    const anotar = async texto => { await registro.fill(texto); await p.click("#mesa-anotar"); };
    const antes = pedidos.length;
    await abrirMesa();
    assert.deepEqual(await p.evaluate(() => Mesa.agentes().map(d => d.nome)), ["Lia", "Bento"]);
    const sala = p.locator("#dlg-mesa .mesa-cenario canvas");
    const quadro = () => sala.evaluate(c => c.toDataURL());
    const inicial = await quadro();
    assert.ok(await sala.evaluate(c => c.getContext("2d").getImageData(160, 12, 1, 1).data[3] === 255));
    if (width === 1440) {
      await p.emulateMedia({ reducedMotion: "no-preference" });
      await p.waitForFunction(base => document.querySelector("#dlg-mesa .mesa-cenario canvas").toDataURL() !== base, inicial);
      await p.emulateMedia({ reducedMotion: "reduce" });
      await p.waitForFunction(base => document.querySelector("#dlg-mesa .mesa-cenario canvas").toDataURL() === base, inicial);
    }
    await p.fill("#mesa-assunto", "Lançamento de sexta");
    await p.selectOption("#mesa-tipo", "decisao");
    await anotar("Abrir a prévia para a equipe.");
    await p.click("#mesa-bento");
    assert.notEqual(await quadro(), inicial);
    await p.fill("#mesa-dono", "Helbert");
    await p.fill("#mesa-prazo", "2026-12-18");
    await anotar("Revisar o convite");
    await p.fill("#mesa-prazo", "2026-12-15");
    await anotar("Validar a versão de teste");
    assert.match(await lista.locator("article").first().textContent(), /Validar/);
    await lista.getByText("Concluir", { exact: true }).first().click();
    assert.match(await lista.locator("article").first().textContent(), /Revisar/);
    await lista.getByText("Editar", { exact: true }).last().click();
    await lista.getByLabel("Responsável").fill("Bia");
    await lista.getByText("Salvar tarefa").click();
    assert.match(await lista.textContent(), /Bia/);
    await p.click("#mesa-minimizar");
    await p.evaluate(() => Mesa.abrir("Lia"));
    assert.equal(await lista.locator("article").count(), 3);
    assert.equal(pedidos.length, antes);
    assert.ok(await p.locator("#dlg-mesa").evaluate(d => d.scrollWidth <= d.clientWidth));
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/mesa-" + width + ".png" });
    await registro.fill("Avalie o convite");
    await p.click("#mesa-bots");
    await alvo.selectOption(maus);
    assert.equal(await campo.inputValue(), "Avalie o convite");
    assert.equal(pedidos.at(-1).tipo, "bots_listar");
    await p.click("#bots-enviar");
    await estado("trabalhando");
    await p.click("#bots-consultar");
    await estado("Resposta recebida");
    await p.click("#bots-levar");
    assert.match(await lista.textContent(), /Pesquisa.*Avalie o convite/s);
    assert.equal(await lista.locator("img").count(), 0);
    await registro.fill("Criar o convite");
    await p.click("#mesa-bots");
    await alvo.selectOption(open);
    await p.click("#bots-enviar");
    await estado("recebeu o evento");
    await p.click("#bots-levar");
    assert.match(await lista.textContent(), /Triagem.*recebeu o evento/s);
    assert.ok(pedidos.slice(antes).every(c => !/Helbert|prévia|sexta/.test(JSON.stringify(c))));
    const n = pedidos.length;
    await p.click("#mesa-debater");
    const falas = p.locator("#debate-falas");
    assert.match(await falas.textContent(), /Abrir a prévia/);
    assert.equal(pedidos.length, n);
    assert.ok(await p.locator("#dlg-debate").evaluate(d => d.scrollWidth <= d.clientWidth));
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/debate-" + width + ".png" });
    await p.click("#debate-salvar");
    assert.match(await lista.textContent(), /Revisão local/);
    await registro.fill("cancelar");
    await p.click("#mesa-debater");
    await p.click("#debate-opcoes summary");
    const preparar = p.locator("#debate-preparar"), situacao = p.locator("#debate-preparo");
    const antesDoPreparo = pedidos.length;
    await preparar.click();
    await situacao.filter({ hasText: "Carregando" }).waitFor();
    await p.fill("#debate-pauta", "pauta privada");
    assert.ok(await p.isDisabled("#debate-iniciar"));
    await preparar.click();
    await situacao.filter({ hasText: "interrompido" }).waitFor();
    await preparar.click();
    await situacao.filter({ hasText: "Modelo carregado" }).waitFor();
    assert.equal(await p.inputValue("#debate-pauta"), "pauta privada");
    assert.match(await falas.textContent(), /Abrir a prévia/);
    assert.equal(pedidos.length, antesDoPreparo + 2);
    for (const pedido of pedidos.slice(antesDoPreparo)) {
      assert.equal(pedido.tipo, "bots_preparar");
      assert.deepEqual(Object.keys(pedido).sort(), ["id", "tipo", "v"]);
    }
    assert.ok(await p.locator("#dlg-debate").evaluate(d => d.scrollWidth <= d.clientWidth));
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/preparo-" + width + ".png" });
    await p.click("#debate-config summary");
    await p.selectOption("#debate-lia", "codex");
    await p.selectOption("#debate-bento", "agy");
    assert.equal(await p.textContent("#debate-comando"), "ponte debate --lia codex --bento agy --aplicar");
    assert.ok(await p.locator("#dlg-debate").evaluate(d => d.scrollWidth <= d.clientWidth));
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/motores-" + width + ".png" });
    await p.selectOption("#debate-lia", "minimax:MiniMax-M4");
    await p.selectOption("#debate-bento", "go:kimi-k3");
    assert.match(await p.textContent("#debate-chaves"), /MINIMAX_API_KEY e OPENCODE_GO_API_KEY/);
    assert.equal(await p.textContent("#debate-comando"), "ponte debate --lia minimax:MiniMax-M4 --bento go:kimi-k3 --aplicar");
    await p.click("#debate-config summary");
    await p.fill("#debate-pauta", "pergunta externa");
    for (const enviar of [false, true]) {
      await p.check("#debate-externo");
      assert.ok(await preparar.isDisabled());
      p.once("dialog", async d => {
        assert.match(d.message(), /codex.*claude.*5 turnos/s);
        await (enviar ? d.accept() : d.dismiss());
      });
      await p.click("#debate-iniciar");
      if (enviar) {
        await falas.getByText("Lia · Síntese").waitFor();
        assert.equal(pedidos.at(-1).tipo, "bots_externo");
        assert.equal(pedidos.at(-1).id, pedidos.at(-2).id);
        await p.click("#debate-opcoes summary");
      } else {
        await p.getByText(/Cancelado. A pergunta/).waitFor();
        assert.equal(pedidos.at(-1).tipo, "bots_perfil");
        assert.equal(pedidos.at(-1).texto, undefined);
      }
      assert.equal(await p.isChecked("#debate-externo"), false);
    }
    await p.fill("#debate-pauta", "cancelar");
    await p.click("#debate-iniciar");
    await falas.getByText("Lia · Proposta").waitFor();
    await p.click("#debate-parar");
    assert.equal(await p.isVisible("#debate-salvar"), false);
    assert.ok(await p.isChecked("#debate-segunda"));
    await p.fill("#debate-pauta", "parar na réplica");
    await p.click("#debate-iniciar");
    await falas.getByText("Lia · Réplica").waitFor();
    assert.match(await p.textContent("#debate-estado"), /4 de 5/);
    assert.equal(await p.locator("#debate-progresso .feito").count(), 3);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/rodada-" + width + ".png" });
    assert.equal(await p.isVisible("#debate-salvar"), false);
    await p.click("#debate-parar");
    await p.fill("#debate-pauta", "ponte antiga");
    await p.click("#debate-iniciar");
    await p.getByText(/síntese antecipada/).waitFor();
    assert.equal(await p.isVisible("#debate-salvar"), false);
    await p.uncheck("#debate-segunda");
    await p.click("#debate-iniciar");
    await falas.getByText("Lia · Síntese").waitFor();
    assert.equal(await falas.locator("article").count(), 3);
    assert.equal(pedidos.at(-1).acao, undefined);
    assert.equal(await falas.locator("img").count(), 0);
    await p.click("#debate-opcoes summary");
    await p.check("#debate-segunda");
    await p.fill("#debate-pauta", "Devemos antecipar a entrega?");
    await p.click("#debate-iniciar");
    await falas.getByText("Lia · Síntese").waitFor();
    assert.deepEqual(await falas.locator("strong").allTextContents(), ["Lia · Proposta", "Bento · Contraponto", "Lia · Réplica", "Bento · Revisão", "Lia · Síntese"]);
    assert.ok(await p.locator("#dlg-debate").evaluate(d => d.scrollWidth <= d.clientWidth));
    assert.equal(await falas.locator("img").count(), 0);
    assert.equal(pedidos.at(-1).texto, "Devemos antecipar a entrega?");
    assert.ok(!/Helbert|sexta|Triagem/.test(JSON.stringify(pedidos.at(-1))));
    assert.ok((await falas.textContent()).includes(sintese));
    assert.equal(await falas.locator(".sintese b").count(), 4);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + "/sintese-" + width + ".png" });
    if (width <= 390) assert.ok(await p.isVisible("#debate-saltar"));
    if (await p.isVisible("#debate-saltar")) {
      await p.click("#debate-saltar");
      assert.equal(await falas.evaluate(el => el.scrollTop), 0);
      await p.click("#debate-saltar");
      assert.ok(await falas.evaluate(el => el.scrollTop > 0));
    }
    await p.click("#debate-salvar");
    assert.match(await lista.textContent(), /Debate com IA local.*Testar antes/s);
    const baixou = p.waitForEvent("download");
    await p.click("#mesa-baixar");
    const arquivo = readFileSync(await (await baixou).path(), "utf8");
    assert.ok(arquivo.replaceAll("\r\n", "\n").includes(sintese));
    assert.match(arquivo, /Revisão local.*Debate com IA local.*Contraponto.*Réplica.*Vou conferir os convites e pedir a cada pessoa que confirme o acesso.*Bento · Revisão.*Confira também os links em uma janela sem sessão iniciada.*Síntese/s);
    assert.match(arquivo, /Lançamento de sexta.*Decisão.*MausBot.*OpenBot.*PLANO DE AÇÃO.*Helbert.*Concluída/s);
    await p.click("#mesa-fim");
    await p.click("#mesa-apagar");
    assert.equal(await p.evaluate(() => Mesa.agentes().length), 0);
    await abrirMesa();
    assert.equal(await lista.textContent(), "");
    await anotar("Anotação privada");
    await p.click("#mesa-minimizar");
    await p.evaluate(() => AcoesBots.abrir("MausBot"));
    await alvo.selectOption(maus);
    assert.equal(await alvo.locator("option").count(), 2);
    await campo.fill("segredo");
    await p.evaluate(() => window.dispatchEvent(new Event("acesso:suspender")));
    assert.equal(await campo.inputValue(), "");
    assert.equal(await p.locator("#dlg-bots").isVisible(), false);
    assert.equal(await lista.textContent(), "");
    // Ponte desligada após suspender. A mesa continua independente do pareamento.
    assert.equal(await p.evaluate(() => Ponte.situacao()), "desligada");
    await p.evaluate(() => document.getElementById("mesa-mapa").click());
    await anotar("Reunião sem integração");
    assert.match(await lista.textContent(), /sem integração/);
    await p.selectOption("#mesa-tipo", "tarefa");
    await anotar("Preparar a reunião");
    await p.click("#mesa-debater");
    assert.match(await falas.textContent(), /responsável e prazo/);
    await p.click("#debate-opcoes summary");
    await preparar.click();
    await situacao.filter({ hasText: "Ligue a ponte" }).waitFor();
    assert.match(await falas.textContent(), /responsável e prazo/);
    await p.evaluate(() => window.dispatchEvent(new Event("apresentacao")));
    assert.equal(await falas.textContent(), "");
    assert.equal(await lista.textContent(), "");
    assert.deepEqual(erros, []);
    await p.close();
    console.log("Ações dos bots OK em " + width + "px");
  }
} finally { await navegador.close(); }
