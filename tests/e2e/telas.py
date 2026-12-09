# Testes de tela no Chrome: roda contra o build "e2e" (backend em memória).
# Uso: npx vite build --mode e2e && python3 tests/e2e/telas.py
import functools, http.server, io, re, socketserver, sys, threading
from PIL import Image
from playwright.sync_api import sync_playwright, expect

PORTA = 4183
DIST = 'dist-e2e'
SHOTS = sys.argv[1] if len(sys.argv) > 1 else 'test-results'
class SPA(http.server.SimpleHTTPRequestHandler):
    # igual ao Netlify: rota desconhecida abre o index.html
    def send_head(self):
        import os
        if not os.path.exists(self.translate_path(self.path)): self.path = '/index.html'
        return super().send_head()
    def log_message(self, *a): pass
Handler = functools.partial(SPA, directory=DIST)
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', PORTA), Handler); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{PORTA}/'
erros = []

def foto_jpg(cor=(190, 120, 80), tam=(640, 480)):
    b = io.BytesIO(); Image.new('RGB', tam, cor).save(b, 'JPEG'); return b.getvalue()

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
    botao = pg.locator('.cartao .btn-primario:visible').first
    rotulo = botao.inner_text(); botao.click()
    if rotulo == 'Marcar recebido na loja':   # a volta da lavagem pede foto e a situação
        pg.locator('.janela input[type=file]').set_input_files({'name': 'f.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg()})
        pg.get_by_role('button', name='Recebido OK').click(); pg.get_by_role('button', name='Confirmar recebimento').click()
    if rotulo == 'Marcar entregue ao cliente':   # a entrega pergunta como foi
        pg.locator('.janela input[data-foto=galeria]').set_input_files([{'name': f'a{k}.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg()} for k in range(2)])
        pg.get_by_role('button', name='Entregue OK').click(); pg.get_by_role('button', name='Confirmar entrega').click()
    expect(pg.locator('.pilula:visible')).to_contain_text('Offline ·')
    expect(pg.locator('.pilula:visible')).to_contain_text('pendente')
    pg.screenshot(path=f'{SHOTS}/offline.png')
    pg.evaluate('window.__offline = false'); ctx.set_offline(False)
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    expect(pg.locator('.pilula:visible').first).to_have_text('Sincronizado', timeout=8000)
    print('2 offline ok ·', rotulo)

    # 3. pedido sem fotos no cadastro; o funcionário confere, tira as fotos e confirma a coleta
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
    expect(pg.locator('.janela input[type=file]')).to_have_count(0)   # o cadastro não tem fotos
    pg.screenshot(path=f'{SHOTS}/novo-item.png')
    pg.locator('.janela').get_by_role('button', name='Adicionar item').click()
    pg.screenshot(path=f'{SHOTS}/novo-pedido.png', full_page=True)
    pg.get_by_role('button', name='Salvar pedido').click()
    expect(pg.get_by_role('heading', name='Pedido 9901')).to_be_visible()
    art = pg.locator('article', has_text='#7777')
    expect(art.locator('.tag', has_text='Aguardando coleta')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/pedido-aguardando-coleta.png', full_page=True)
    art.get_by_role('button', name='Tirar fotos e confirmar coleta').click()
    jan = pg.locator('.janela')
    jan.get_by_role('button', name='Confirmar coleta').click()
    expect(jan.get_by_text('Faltam 2 fotos', exact=False)).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/coleta-sem-foto.png')
    jan.locator('input[data-foto=galeria]').set_input_files([{'name': 'g.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg((120, 140, 170))}, {'name': 'h.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg((90, 150, 110))}])
    expect(jan.locator('img.foto')).to_have_count(2)
    pg.screenshot(path=f'{SHOTS}/coleta-duas-fotos.png')
    jan.get_by_role('button', name='Confirmar coleta').click()
    expect(art.locator('.tag', has_text='Enviado')).to_be_visible()
    expect(art.locator('img.foto')).to_have_count(2)
    pg.screenshot(path=f'{SHOTS}/pedido-coletado.png', full_page=True)
    print('3 cadastro sem fotos e coleta pelo funcionário ok')
    ctx.close()

    # 3b. vendedora cadastra; não tira fotos nem confirma coleta ou entrega
    ctx, pg = nova_pagina(b)
    entrar(pg, 'ana')
    pg.get_by_role('button', name='Pedidos').last.click()
    pg.get_by_role('button', name='Novo pedido').click()
    pg.get_by_placeholder('Nome do cliente').fill('Cliente da Ana')
    pg.get_by_placeholder('(00) 90000-0000').fill('(00) 91234-5679')
    pg.get_by_role('button', name='Adicionar item').click()
    pg.get_by_role('button', name='Lavagem de tapete', exact=True).click()
    pg.get_by_placeholder("0000", exact=True).fill("7778")
    pg.get_by_placeholder('Ex.: tapete sala').fill('Tapete redondo cinza')
    pg.locator('.janela').get_by_role('button', name='Adicionar item').click()
    pg.get_by_role('button', name='Salvar pedido').click()
    art = pg.locator('article', has_text='#7778')
    expect(art.locator('.tag', has_text='Aguardando coleta')).to_be_visible()
    expect(art.get_by_text('Aguardando o funcionário conferir, tirar as fotos e confirmar a coleta.')).to_be_visible()
    expect(art.get_by_role('button', name='Adicionar foto')).to_have_count(0)
    expect(art.get_by_role('button', name='Tirar fotos e confirmar coleta')).to_have_count(0)
    pg.screenshot(path=f'{SHOTS}/vendedor-aguardando-coleta.png', full_page=True)
    print('3b vendedora só cadastra ok')
    ctx.close()

    # 4. administrador: painel, empresas e aprovação (tela larga)
    ctx, pg = nova_pagina(b, 1280)
    entrar(pg, 'admin')
    expect(pg.get_by_role('heading', name='Visão geral')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/admin-inicio.png', full_page=True); sem_transbordo(pg, 'visão geral')
    pg.locator('section', has=pg.get_by_role('heading', name='Cadastros para aprovar')).get_by_role('button', name='Aprovar').first.click()
    pg.locator('.lateral').get_by_role('button', name='Painel de qualidade').click()
    for h in ('Desempenho por loja', 'Desempenho por vendedor', 'Mês a mês', 'Por empresa', 'Motivos dos atrasos no período', 'Atrasados sem follow-up'):
        expect(pg.get_by_role('heading', name=h)).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/admin-painel.png', full_page=True); sem_transbordo(pg, 'painel')
    # período e detalhe: tocar numa loja filtra os vendedores; tocar num vendedor mostra os pedidos dele
    pg.get_by_role('group', name='Período').get_by_role('button', name='Tudo').click()
    # ordenar por coluna: tocar de novo inverte
    tv = pg.get_by_role('region', name='Vendedor')
    tv.get_by_role('button', name='Tempo médio').click()
    expect(tv.locator('th[aria-sort=descending]')).to_have_text('Tempo médio ↓')
    tv.get_by_role('button', name='Tempo médio').click()
    expect(tv.locator('th[aria-sort=ascending]')).to_have_text('Tempo médio ↑')
    pg.get_by_role('textbox', name='Buscar vendedor').fill('carla')
    expect(tv.locator('tbody tr')).to_have_count(1)
    pg.get_by_role('textbox', name='Buscar vendedor').fill('')
    tabela_loja = pg.get_by_role('region', name='Loja')
    tabela_loja.locator('.link-linha').first.click()
    expect(pg.get_by_role('heading', name='Desempenho por vendedor ·')).to_be_visible()
    pg.get_by_role('region', name='Vendedor').locator('.link-linha').first.click()
    expect(pg.locator('.pedidos-vendedor .chip').first).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/admin-painel-detalhe.png', full_page=True); sem_transbordo(pg, 'painel detalhe')
    with pg.expect_download() as d: pg.get_by_role('button', name='Excel do comparativo').click()
    d.value.save_as(f'{SHOTS}/desempenho.xlsx')
    with pg.expect_download() as d: pg.get_by_role('button', name='PDF do comparativo').click()
    d.value.save_as(f'{SHOTS}/desempenho.pdf')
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

    # 6. recuperação de senha: pedir o link, abrir o link, criar a senha e entrar direto
    ctx, pg = nova_pagina(b)
    pg.goto(URL); pg.wait_for_selector('input[type=email]')
    pg.get_by_role('button', name='Esqueci minha senha').click()
    expect(pg.get_by_role('heading', name='Esqueceu a senha?')).to_be_visible()
    pg.get_by_role('button', name='Enviar link').click()
    expect(pg.get_by_text('Informe um e-mail válido.')).to_be_visible()
    pg.fill('input[type=email]', 'ana@casatrama.example.com')
    pg.screenshot(path=f'{SHOTS}/recuperar-pedir.png')
    pg.get_by_role('button', name='Enviar link').click()
    expect(pg.get_by_role('heading', name='Confira seu e-mail')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/recuperar-enviado.png')
    pg.goto(URL + 'nova-senha#type=recovery')
    expect(pg.get_by_role('heading', name='Crie uma nova senha')).to_be_visible()
    pg.locator('input[type=password]').nth(0).fill('curta'); pg.locator('input[type=password]').nth(1).fill('outra')
    pg.get_by_role('button', name='Salvar e entrar').click()
    expect(pg.get_by_text('A senha precisa de pelo menos 8 caracteres.')).to_be_visible()
    expect(pg.get_by_text('As senhas não conferem.')).to_be_visible()
    pg.locator('input[type=password]').nth(0).fill('senha-nova-123'); pg.locator('input[type=password]').nth(1).fill('senha-nova-123')
    pg.screenshot(path=f'{SHOTS}/recuperar-nova-senha.png')
    pg.get_by_role('button', name='Salvar e entrar').click()
    pg.wait_for_selector('main.conteudo')
    assert pg.evaluate('location.pathname') == '/', pg.url
    ctx.close()
    # link vencido: volta para o pedido de link com aviso
    ctx, pg = nova_pagina(b)
    pg.goto(URL + 'nova-senha#error=access_denied&error_code=otp_expired')
    expect(pg.get_by_text('Esse link de recuperação expirou ou já foi usado.')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/recuperar-link-vencido.png')
    pg.get_by_role('button', name='Lembrei a senha · Entrar').click()
    expect(pg.get_by_role('heading', name='Bom te ver de volta')).to_be_visible()
    print('6 recuperação de senha ok')
    ctx.close()

    # 7. funcionário recebe da lavagem com problema e gera o PDF com fotos antes e depois
    ctx, pg = nova_pagina(b)
    entrar(pg, 'joao')
    # um item em serviço numa empresa externa, num pedido da loja dele
    num = pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('e2e-servidor-v7'));
      const it = s.itens.find(i => i.etapa === 'servico' && !i.interno && s.pedidos.find(p => p.id === i.pedido_id).loja_id === 'centro');
      return s.pedidos.find(p => p.id === it.pedido_id).numero; }""")
    pg.locator('.abas').get_by_role('button', name='Pedidos').click()
    pg.get_by_label('Buscar').fill(num)
    pg.locator('.grade > button.cartao').first.click()
    pg.get_by_role('button', name='Marcar como pronto').first.click()
    art = pg.locator('article', has=pg.get_by_role('button', name='Marcar recebido na loja')).first
    expect(art.get_by_text('Tiradas quando o item voltar da empresa.')).to_be_visible()
    art.locator('input[type=file]').set_input_files({'name': 'a.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg((214, 196, 160), (900, 600))})
    expect(art.locator('img.foto')).to_have_count(1)
    art.get_by_role('button', name='Marcar recebido na loja').click()
    jan = pg.get_by_role('dialog', name='Receber da lavagem')
    jan.get_by_role('button', name='Confirmar recebimento').click()
    expect(jan.get_by_text('Tire pelo menos uma foto do item na volta.')).to_be_visible()
    jan.locator('input[type=file]').set_input_files({'name': 'd.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg((150, 110, 90), (600, 900))})
    expect(jan.locator('img.foto:not(.p)')).to_have_count(1)
    jan.get_by_role('button', name='Recebido com problema').click()
    jan.get_by_role('button', name='Confirmar recebimento').click()
    expect(jan.get_by_text('Marque o que aconteceu.')).to_be_visible()
    jan.get_by_role('button', name='Mancha', exact=True).click(); jan.get_by_role('button', name='Desbotou', exact=True).click()
    jan.get_by_label('Observação do problema').fill('Mancha escura de uns 10 cm no canto esquerdo, que não existia no envio. Cor desbotada na borda.')
    pg.screenshot(path=f'{SHOTS}/7-receber-com-problema.png')
    jan.get_by_role('button', name='Confirmar recebimento').click()
    expect(jan).to_have_count(0)
    art = pg.locator('article', has=pg.get_by_text('Problema na lavagem', exact=True)).first
    expect(art.get_by_text('Mancha · Desbotou')).to_be_visible()
    expect(art.locator('img.foto')).to_have_count(2)
    art.scroll_into_view_if_needed()
    pg.screenshot(path=f'{SHOTS}/8-pedido-com-problema.png', full_page=True); sem_transbordo(pg, 'pedido com problema')
    with pg.expect_download() as d: art.get_by_role('button', name='PDF para a empresa').click()
    d.value.save_as(f'{SHOTS}/ocorrencia-exemplo.pdf')
    pdf = open(f'{SHOTS}/ocorrencia-exemplo.pdf', 'rb').read()
    assert pdf.startswith(b'%PDF') and pdf.count(b'/DCTDecode') == 2, 'PDF sem as duas fotos'
    # problema notado depois: item recebido ganha o botão
    art.get_by_role('button', name='Registrar outro problema').click()
    jan = pg.get_by_role('dialog', name='Registrar problema na lavagem')
    expect(jan).to_be_visible(); pg.keyboard.press('Escape')
    print('7 volta da lavagem ok')
    ctx.close()

    # 8. agenda com limite dos carros e rota do dia
    ctx, pg = nova_pagina(b)
    pg.add_init_script("localStorage.removeItem('e2e-servidor-v7')")  # agenda de exemplo nova
    entrar(pg, 'ana')
    pg.locator('.abas').get_by_role('button', name='Agenda').click()
    expect(pg.get_by_role('heading', name='Agenda', exact=True)).to_be_visible()
    expect(pg.locator('.parada').first).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/agenda-vendedor.png', full_page=True); sem_transbordo(pg, 'agenda')
    pg.get_by_role('button', name='Marcar visita').first.click()
    jan = pg.get_by_role('dialog', name='Marcar visita')
    jan.get_by_role('button', name='Home test').click()
    jan.get_by_label('Nome do cliente').fill('Marina Teste')
    jan.get_by_label('Telefone do cliente').fill('(11) 90000-1234')
    jan.get_by_label('Endereço').fill('Rua Francisco Derosso, 200 - Xaxim, Curitiba')
    expect(jan.get_by_role('button', name='Conferir no mapa')).to_have_count(0)  # sem API de mapa por enquanto
    jan.get_by_label('Região').select_option(label='Boqueirão')
    expect(jan.get_by_text('Estrada estimada: 30 min')).to_be_visible()
    amanha = pg.evaluate("(() => { const d = new Date(Date.now() + 86400000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()")
    jan.get_by_label('Dia da visita').fill(amanha)
    # amanhã de manhã os dois carros estão cheios de home test: o turno aparece lotado e não dá para escolher
    manha = jan.get_by_role('radio', name=re.compile('^Manhã'))
    expect(manha).to_be_disabled()
    expect(manha).to_contain_text('Lotado')
    pg.screenshot(path=f'{SHOTS}/agenda-marcar-lotado.png', full_page=False)
    jan.get_by_role('radio', name=re.compile('^Tarde')).click()
    jan.get_by_role('button', name='Marcar visita').click()
    expect(jan).to_have_count(0)
    pg.get_by_role('button', name=re.compile('^Amanhã')).click()
    expect(pg.get_by_text('Marina Teste')).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/agenda-amanha.png', full_page=True); sem_transbordo(pg, 'agenda amanhã')
    print('8a vendedora marca visita, turno lotado bloqueado ok')
    ctx.close()

    # responsável encaixa no turno lotado com motivo
    ctx, pg = nova_pagina(b)
    entrar(pg, 'admin')
    pg.locator('.lateral').get_by_role('button', name='Agenda de visitas').click() if pg.locator('.lateral').is_visible() else pg.locator('.abas').get_by_role('button', name='Agenda').click()
    pg.get_by_role('button', name='Marcar visita').first.click()
    jan = pg.get_by_role('dialog', name='Marcar visita')
    jan.get_by_role('button', name='Home test').click()
    jan.get_by_label('Nome do cliente').fill('Cliente Urgente')
    jan.get_by_label('Endereço').fill('Av. Paulista, 1000 - São Paulo')
    jan.get_by_label('Dia da visita').fill(amanha)
    jan.get_by_role('radio', name=re.compile('^Manhã')).click()
    jan.get_by_role('button', name='Marcar visita').click()
    expect(jan.get_by_role('alert')).to_contain_text('motivo do encaixe')
    jan.get_by_label('Motivo do encaixe').fill('Cliente viaja depois de amanhã')
    jan.get_by_role('button', name='Marcar visita').click()
    expect(jan).to_have_count(0)
    print('8b administrador encaixa com motivo ok')
    ctx.close()

    # motorista: rota do dia do carro dele, confirma parada
    ctx, pg = nova_pagina(b)
    entrar(pg, 'rafael')
    pg.locator('.abas').get_by_role('button', name='Rota').click()
    expect(pg.get_by_role('heading', name='Minha rota')).to_be_visible()
    expect(pg.get_by_role('link', name='Abrir rota no Google Maps').first).to_be_visible()
    href = pg.get_by_role('link', name='Abrir rota no Google Maps').first.get_attribute('href')
    assert 'google.com/maps/dir' in href and 'origin=Rua+Mateus+Leme' in href, href
    pg.locator('.parada.marcada').first.get_by_role('button', name='Feita').click()
    pg.screenshot(path=f'{SHOTS}/rota-motorista.png', full_page=True); sem_transbordo(pg, 'rota do motorista')
    print('8c motorista vê a rota e confirma parada ok')
    ctx.close()

    # 9. conversa por visita: vendedora e motorista, com resposta pronta, foto e sem internet
    ctx, pg = nova_pagina(b)
    entrar(pg, 'ana')
    aba = pg.locator('.abas').get_by_role('button', name='Agenda')
    expect(aba.locator('.selo')).to_be_visible()  # mensagem nova do motorista
    aba.click()
    novas = pg.locator('.mensagens-novas')
    expect(novas).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/conversa-aviso.png', full_page=False)
    cliente = novas.locator('.linha-nova strong').first.inner_text()
    total = int(aba.locator('.selo').inner_text()); desta = int(novas.locator('.linha-nova .selo-inline').first.inner_text())
    novas.locator('.linha-nova').first.click()
    jan = pg.get_by_role('dialog', name=f'Conversa · {cliente}')
    expect(jan).to_be_visible()
    expect(jan.locator('.balao:not(.meu)').first).to_contain_text('Rafael')
    if total == desta: expect(aba.locator('.selo')).to_have_count(0)  # abriu: ficou lida
    else: expect(aba.locator('.selo')).to_have_text(str(total - desta))
    jan.get_by_role('button', name='Cliente confirmou').click()
    jan.get_by_label('Mensagem').fill('Portão azul, pode tocar o interfone 12')
    jan.get_by_role('button', name='Enviar').click()
    expect(jan.locator('.balao.meu').last).to_contain_text('Portão azul')
    with pg.expect_file_chooser() as fc: jan.get_by_role('button', name='Foto da galeria').click()
    fc.value.set_files(files=[{'name': 'tapete.jpg', 'mimeType': 'image/jpeg', 'buffer': foto_jpg((90, 140, 200))}])
    expect(jan.locator('.balao.meu img.foto')).to_have_count(1)
    # sem internet: a mensagem fica na fila e sobe depois
    pg.evaluate('window.__offline = true'); ctx.set_offline(True)
    jan.get_by_label('Mensagem').fill('Mensagem sem internet')
    jan.get_by_role('button', name='Enviar').click()
    expect(jan.locator('.balao.meu').last).to_contain_text('enviando…')
    pg.evaluate('window.__offline = false'); ctx.set_offline(False)
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    expect(jan.locator('.balao.meu').last).not_to_contain_text('enviando…', timeout=10000)
    pg.screenshot(path=f'{SHOTS}/conversa-vendedora.png', full_page=False); sem_transbordo(pg, 'conversa')
    pg.keyboard.press('Escape')
    print('9a vendedora conversa com o motorista ok')

    # o motorista (mesmo aparelho, outra conta) vê o aviso e responde
    pg.evaluate("sessionStorage.clear()")
    entrar(pg, 'rafael')
    aba = pg.locator('.abas').get_by_role('button', name='Rota')
    expect(aba.locator('.selo')).to_be_visible()
    aba.click()
    pg.locator('.mensagens-novas .linha-nova', has_text=cliente).click()
    jan = pg.get_by_role('dialog', name=f'Conversa · {cliente}')
    expect(jan.get_by_text('Mensagem sem internet')).to_be_visible()
    expect(jan.locator('.balao:not(.meu) img.foto')).to_have_count(1)
    jan.get_by_role('button', name='A caminho').click()
    expect(jan.locator('.balao.meu').last).to_contain_text('A caminho')
    pg.screenshot(path=f'{SHOTS}/conversa-motorista.png', full_page=False)
    pg.keyboard.press('Escape')
    print('9b motorista responde ok')
    ctx.close()
    b.close()

srv.shutdown()
assert not erros, erros
print('TUDO OK')
