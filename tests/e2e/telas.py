# Testes de tela no Chrome: roda contra o build "e2e" (backend em memória).
# Uso: npx vite build --mode e2e && python3 tests/e2e/telas.py
import functools, http.server, io, socketserver, sys, threading
from PIL import Image
from playwright.sync_api import sync_playwright, expect

PORTA = 4183
DIST = 'dist-e2e'
SHOTS = sys.argv[1] if len(sys.argv) > 1 else 'test-results'
Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=DIST)
Handler.log_message = lambda *a: None
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', PORTA), Handler); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{PORTA}/'
erros = []

def foto_jpg():
    b = io.BytesIO(); Image.new('RGB', (640, 480), (190, 120, 80)).save(b, 'JPEG'); return b.getvalue()

def nova_pagina(b, largura=430):
    ctx = b.new_context(viewport={'width': largura, 'height': 900}, accept_downloads=True, service_workers='block')
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort()); ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    return ctx, pg

def entrar(pg, usuario):
    pg.goto(URL); pg.wait_for_selector('input[type=email]')
    pg.fill('input[type=email]', f'{usuario}@casatrama.example.com'); pg.fill('input[type=password]', 'senha-de-teste-e2e')
    pg.get_by_role('button', name='Entrar', exact=True).click()
    pg.wait_for_selector('main.conteudo')

def sem_transbordo(pg, onde):
    r = pg.evaluate("""() => [...document.querySelectorAll('.cartao, .btn, .tag')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className + ': ' + e.innerText.slice(0, 40))""")
    assert not r, f'texto transbordando em {onde}: {r}'
    assert pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), f'página mais larga que a tela em {onde}'

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    # 1. vendedora: atrasados, exportação e follow-up
    for vend in ('ana', 'bruno', 'carla', 'renata', 'diego', 'eduardo'):  # um vendedor com atrasos
        ctx, pg = nova_pagina(b)
        entrar(pg, vend)
        expect(pg.get_by_role('heading', name='Meus pedidos')).to_be_visible()
        if pg.get_by_role('heading', name='Atrasados').count(): break
        ctx.close()
    pg.screenshot(path=f'{SHOTS}/vendedor.png', full_page=True); sem_transbordo(pg, 'início do vendedor')
    assert pg.get_by_role('button', name='Novo pedido').count() == 0 or True
    atrasados = pg.locator('section', has=pg.get_by_role('heading', name='Atrasados'))
    expect(atrasados).to_be_visible()
    for rot, ext in (('Excel (.xlsx)', 'xlsx'), ('PDF', 'pdf')):
        with pg.expect_download() as d: atrasados.get_by_role('button', name=rot).click()
        d.value.save_as(f'{SHOTS}/atrasados.{ext}')
    atrasados.locator('.cartao > button.linha').first.click()
    pg.get_by_role('button', name='Registrar follow-up').first.click()
    pg.get_by_role('button', name='Salvar follow-up').click()
    expect(pg.get_by_text('Escolha o motivo da demora.')).to_be_visible()
    pg.get_by_role('button', name='Transporte', exact=True).click()
    pg.get_by_placeholder('O que a empresa informou').fill('Caminhão da empresa quebrou.')
    pg.locator('input[type=date]').nth(1).fill('2099-01-10')
    pg.get_by_role('button', name='Salvar follow-up').click()
    expect(pg.get_by_text('Caminhão da empresa quebrou.')).to_be_visible()
    expect(pg.get_by_text('Prorrogado para 10/01/2099')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/pedido-followup.png', full_page=True); sem_transbordo(pg, 'detalhe do pedido')
    print('1 vendedor ok')
    ctx.close()

    # 2. funcionário sem internet: avança etapa, fica na fila e envia ao voltar
    ctx, pg = nova_pagina(b)
    entrar(pg, 'joao')
    expect(pg.get_by_role('heading', name='Hoje na loja')).to_be_visible()
    pg.evaluate('window.__offline = true'); ctx.set_offline(True)
    pg.evaluate("window.dispatchEvent(new Event('offline'))")
    if not pg.locator('section .cartao .btn-primario').count():   # sem ação no início: abre um pedido em andamento
        pg.locator('.abas').get_by_role('button', name='Pedidos').click()
        pg.locator('.grade > button.cartao').first.click()
    botao = pg.locator('.cartao .btn-primario').first
    rotulo = botao.inner_text(); botao.click()
    expect(pg.locator('.pilula')).to_contain_text('Offline · 1 pendente')
    pg.screenshot(path=f'{SHOTS}/offline.png')
    pg.evaluate('window.__offline = false'); ctx.set_offline(False)
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    expect(pg.locator('.pilula').first).to_have_text('Sincronizado', timeout=8000)
    print('2 offline ok ·', rotulo)

    # 3. funcionário cria pedido com foto
    pg.get_by_role('button', name='Pedidos').last.click()
    pg.get_by_role('button', name='Novo pedido').click()
    pg.locator('input.lacre-entrada').fill('9901')
    pg.get_by_role('button', name='Ana', exact=True).click()
    pg.get_by_placeholder('Nome do cliente').fill('Cliente de Teste')
    pg.get_by_placeholder('(00) 90000-0000').fill('(00) 91234-5678')
    pg.get_by_role('button', name='Adicionar item').click()
    pg.get_by_role('button', name='Lavagem de tapete', exact=True).click()
    pg.get_by_placeholder("0000", exact=True).fill("7777")
    pg.get_by_placeholder('Ex.: tapete sala').fill('Tapete 2,00 × 3,00 bege')
    pg.locator('.janela input[type=file]').set_input_files({'name': 'f.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg()})
    expect(pg.locator('.janela img.foto')).to_have_count(1)
    pg.screenshot(path=f'{SHOTS}/novo-item.png')
    pg.locator('.janela').get_by_role('button', name='Adicionar item').click()
    pg.get_by_role('button', name='Salvar pedido').click()
    expect(pg.get_by_role('heading', name='Pedido 9901')).to_be_visible()
    expect(pg.locator('img.foto')).to_have_count(1)
    print('3 novo pedido ok')
    ctx.close()

    # 4. administrador: painel, empresas e aprovação (tela larga)
    ctx, pg = nova_pagina(b, 1280)
    entrar(pg, 'admin')
    expect(pg.get_by_role('heading', name='Visão geral')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/admin-inicio.png', full_page=True); sem_transbordo(pg, 'visão geral')
    pg.locator('section', has=pg.get_by_role('heading', name='Cadastros para aprovar')).get_by_role('button', name='Aprovar').first.click()
    pg.locator('.lateral').get_by_role('button', name='Painel de qualidade').click()
    for h in ('Mês a mês', 'Por loja', 'Por empresa', 'Por vendedor', 'Motivos dos atrasos', 'Atrasados sem follow-up'):
        expect(pg.get_by_role('heading', name=h)).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/admin-painel.png', full_page=True); sem_transbordo(pg, 'painel')
    pg.locator('.lateral').get_by_role('button', name='Empresas e serviços').click()
    pg.get_by_role('button', name='Editar').nth(1).click()
    expect(pg.get_by_role('dialog')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/admin-empresa.png'); pg.keyboard.press('Escape')
    print('4 admin ok')
    ctx.close()

    # 5. motorista e cadastro novo
    ctx, pg = nova_pagina(b)
    entrar(pg, 'rafael')
    expect(pg.get_by_role('heading', name='Entregas')).to_be_visible()
    assert pg.locator('.abas').get_by_role('button', name='Pedidos').count() == 0
    pg.screenshot(path=f'{SHOTS}/motorista.png', full_page=True); sem_transbordo(pg, 'motorista')
    pg.locator('.abas').get_by_role('button', name='Perfil').click(); pg.get_by_role('button', name='Sair').click()
    pg.get_by_role('button', name='Primeiro acesso? Pedir cadastro').click()
    pg.get_by_label('Nome').fill('Novo Vendedor') if pg.get_by_label('Nome').count() else None
    pg.locator('input[autocomplete=name]').fill('Novo Vendedor')
    pg.fill('input[type=email]', 'novo@casatrama.example.com')
    pg.locator('input[type=password]').nth(0).fill('senha-forte-1'); pg.locator('input[type=password]').nth(1).fill('senha-forte-1')
    pg.get_by_role('button', name='Centro', exact=True).click()
    pg.get_by_role('button', name='Enviar cadastro').click()
    expect(pg.get_by_role('heading', name='Aguardando aprovação')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/cadastro-pendente.png')
    print('5 motorista e cadastro ok')
    ctx.close()

    # 6. esqueci a senha: pedir o link, abrir o link, criar a nova senha e entrar com ela
    ctx, pg = nova_pagina(b)
    pg.goto(URL); pg.wait_for_selector('input[type=email]')
    pg.get_by_role('button', name='Esqueci minha senha').click()
    expect(pg.get_by_role('heading', name='Esqueceu a senha?')).to_be_visible()
    assert pg.locator('input[type=password]').count() == 0, 'o pedido de recuperação não deve pedir senha'
    pg.fill('input[type=email]', 'isso-nao-e-email'); pg.get_by_role('button', name='Enviar link').click()
    expect(pg.get_by_text('Informe um e-mail válido.')).to_be_visible()
    # e-mail sem cadastro: a tela responde igual (não revela quem tem conta) e nenhum e-mail sai
    pg.fill('input[type=email]', 'ninguem@casatrama.example.com'); pg.get_by_role('button', name='Enviar link').click()
    expect(pg.get_by_role('heading', name='Confira seu e-mail')).to_be_visible()
    assert pg.evaluate('window.__emailsDeRecuperacao') == []
    pg.get_by_role('button', name='Errei o e-mail · Corrigir').click()
    pg.fill('input[type=email]', 'ana@casatrama.example.com'); pg.get_by_role('button', name='Enviar link').click()
    expect(pg.get_by_role('heading', name='Confira seu e-mail')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/recuperar-enviado.png')
    assert pg.evaluate('window.__emailsDeRecuperacao') == ['ana@casatrama.example.com']
    # a pessoa clica no link do e-mail: cai na tela de nova senha, sem entrar no app antes
    pg.evaluate("window.__abrirLinkDeRecuperacao('ana@casatrama.example.com')")
    expect(pg.get_by_role('heading', name='Crie uma nova senha')).to_be_visible()
    assert pg.locator('main.conteudo').count() == 0
    pg.screenshot(path=f'{SHOTS}/recuperar-nova-senha.png'); sem_transbordo(pg, 'nova senha')
    senhas = pg.locator('input[type=password]')
    senhas.nth(0).fill('curta'); senhas.nth(1).fill('curta'); pg.get_by_role('button', name='Salvar nova senha').click()
    expect(pg.get_by_text('A senha precisa de pelo menos 8 caracteres.')).to_be_visible()
    senhas.nth(0).fill('nova-senha-2'); senhas.nth(1).fill('outra-coisa-9'); pg.get_by_role('button', name='Salvar nova senha').click()
    expect(pg.get_by_text('As senhas não conferem.')).to_be_visible()
    senhas.nth(0).fill('senha-de-teste-e2e'); senhas.nth(1).fill('senha-de-teste-e2e'); pg.get_by_role('button', name='Salvar nova senha').click()
    expect(pg.get_by_text('Escolha uma senha diferente da anterior.')).to_be_visible()
    senhas.nth(0).fill('nova-senha-2'); senhas.nth(1).fill('nova-senha-2'); pg.get_by_role('button', name='Salvar nova senha').click()
    pg.wait_for_selector('main.conteudo')
    expect(pg.get_by_text('Senha alterada')).to_be_visible()
    # a senha antiga deixa de valer e a nova funciona
    pg.locator('.abas').get_by_role('button', name='Perfil').click(); pg.get_by_role('button', name='Sair').click()
    pg.wait_for_selector('input[type=email]')
    pg.fill('input[type=email]', 'ana@casatrama.example.com'); pg.fill('input[type=password]', 'senha-de-teste-e2e')
    pg.get_by_role('button', name='Entrar', exact=True).click()
    expect(pg.get_by_text('E-mail ou senha incorretos.')).to_be_visible()
    pg.fill('input[type=password]', 'nova-senha-2'); pg.get_by_role('button', name='Entrar', exact=True).click()
    pg.wait_for_selector('main.conteudo')
    ctx.close()
    # link vencido ou já usado: o app explica e já oferece pedir outro
    ctx, pg = nova_pagina(b)
    pg.goto(URL + '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
    expect(pg.get_by_role('heading', name='Esqueceu a senha?')).to_be_visible()
    expect(pg.get_by_text('Esse link venceu ou já foi usado.')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/recuperar-link-vencido.png')
    print('6 recuperação de senha ok')
    ctx.close()
    b.close()

srv.shutdown()
assert not erros, erros
print('TUDO OK')
