# Problema na entrega: motorista registra com foto, cliente que não aceita, aviso e PDF para o vendedor.
# Uso: npx vite build --mode e2e && python3 tests/e2e/entrega.py
import functools, http.server, io, socketserver, sys, threading, os
from PIL import Image
from playwright.sync_api import sync_playwright, expect
DIST = sys.argv[1] if len(sys.argv) > 1 else 'dist-e2e'; SHOTS = sys.argv[2] if len(sys.argv) > 2 else 'test-results'; PORTA = 4190
class SPA(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        if not os.path.exists(self.translate_path(self.path)): self.path = '/index.html'
        return super().send_head()
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', PORTA), functools.partial(SPA, directory=DIST)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{PORTA}/'; erros = []
def foto(cor, tam=(900, 600)):
    b = io.BytesIO(); Image.new('RGB', tam, cor).save(b, 'JPEG'); return b.getvalue()
def entrar(pg, u):
    pg.goto(URL); pg.wait_for_selector('input[type=email]')
    pg.fill('input[type=email]', f'{u}@casatrama.example.com'); pg.fill('input[type=password]', 'senha-de-teste-e2e')
    pg.get_by_role('button', name='Entrar', exact=True).click(); pg.wait_for_selector('main.conteudo')
def sair(pg):
    pg.locator('.abas').get_by_role('button', name='Perfil').click(); pg.get_by_role('button', name='Sair').click(); pg.wait_for_selector('input[type=email]')
def sem_transbordo(pg, onde):
    r = pg.evaluate("""() => [...document.querySelectorAll('.cartao, .btn, .tag')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map(e => e.className + ': ' + e.innerText.slice(0, 40))""")
    assert not r, f'transbordo em {onde}: {r}'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 430, 'height': 900}, accept_downloads=True, service_workers='block')
    ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort()); ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept())
    entrar(pg, 'rafael')
    sec = pg.locator('section', has=pg.get_by_role('heading', name='Entregar ao cliente'))
    cards = sec.get_by_role('button', name='Marcar entregue ao cliente')
    n0 = cards.count(); assert n0 >= 2, n0
    # 1) entregue com problema
    cards.first.click()
    jan = pg.get_by_role('dialog', name='Entregar ao cliente')
    jan.get_by_role('button', name='Entregue OK').click()
    jan.get_by_role('button', name='Confirmar entrega').click()
    expect(jan.get_by_text('Faltam 2 fotos do tapete ambientado', exact=False)).to_be_visible()
    jan.locator('input[data-foto=galeria]').set_input_files({'name': 'e.jpg', 'mimeType': 'image/jpeg', 'buffer': foto((170, 120, 90))})
    jan.get_by_role('button', name='Confirmar entrega').click()
    expect(jan.get_by_text('Falta 1 foto do tapete ambientado', exact=False)).to_be_visible()
    jan.locator('input[data-foto=galeria]').set_input_files({'name': 'e2.jpg', 'mimeType': 'image/jpeg', 'buffer': foto((150, 140, 110), (600, 900))})
    jan.get_by_role('button', name='Entregue com problema').click()
    pg.screenshot(path=f'{SHOTS}/0-fotos-tapete-ambientado.png')
    jan.get_by_role('button', name='Confirmar entrega').click()
    expect(jan.get_by_text('Marque o que aconteceu.')).to_be_visible()
    jan.get_by_role('button', name='Avaria no transporte').click()
    jan.get_by_role('button', name='Confirmar entrega').click()
    expect(jan.get_by_text('Marque onde está o problema no tapete.')).to_be_visible()
    jan.get_by_role('group', name='Onde está o problema').get_by_role('button', name='Franja').click()
    jan.get_by_label('Tamanho aproximado').fill('lado direito inteiro')
    jan.get_by_label('O que o cliente disse').fill('Gostou da limpeza, mas reclamou da franja dobrada.')
    jan.get_by_role('button', name='Confirmar entrega').click()
    expect(jan.get_by_text('Escolha o próximo passo combinado.')).to_be_visible()
    jan.get_by_role('button', name='Reparo').click()
    pg.screenshot(path=f'{SHOTS}/1-entrega-com-problema.png', full_page=True)
    jan.get_by_role('button', name='Confirmar entrega').click(); expect(jan).to_have_count(0)
    expect(cards).to_have_count(n0 - 1)
    # 2) cliente não aceitou: item continua pronto
    cards.first.click()
    jan = pg.get_by_role('dialog', name='Entregar ao cliente')
    jan.get_by_role('button', name='Cliente não aceitou').click()
    jan.locator('input[data-foto=galeria]').set_input_files([{'name': 'r.jpg', 'mimeType': 'image/jpeg', 'buffer': foto((120, 100, 140), (600, 900))}, {'name': 'r2.jpg', 'mimeType': 'image/jpeg', 'buffer': foto((100, 120, 140))}])
    jan.get_by_role('button', name='Cliente reclamou do resultado').click(); jan.get_by_role('button', name='Mancha ou sujeira').click()
    jan.get_by_role('group', name='Onde está o problema').get_by_role('button', name='Centro').click()
    jan.get_by_label('Tamanho aproximado').fill('uns 15 cm')
    jan.get_by_label('O que o cliente disse').fill('A mancha de vinho continua; não quis receber. Tapete voltou no carro.')
    jan.get_by_role('button', name='Voltar para relavar').click()
    pg.screenshot(path=f'{SHOTS}/2-cliente-nao-aceitou.png', full_page=True)
    jan.get_by_role('button', name='Registrar recusa').click(); expect(jan).to_have_count(0)
    expect(cards).to_have_count(n0 - 1)
    # 3) entregue OK sem foto: um toque e confirma
    cards.nth(1).click()
    jan = pg.get_by_role('dialog', name='Entregar ao cliente')
    jan.locator('input[data-foto=galeria]').set_input_files([{'name': f'o{k}.jpg', 'mimeType': 'image/jpeg', 'buffer': foto((90, 130, 100))} for k in range(2)])
    jan.get_by_role('button', name='Entregue OK').click(); jan.get_by_role('button', name='Confirmar entrega').click(); expect(jan).to_have_count(0)
    expect(cards).to_have_count(n0 - 2)
    s = pg.evaluate("() => JSON.parse(localStorage.getItem('e2e-servidor-v7'))")
    ocs = s['ocorrencias']; assert len(ocs) == 2 and all(o['momento'] == 'entrega' for o in ocs) and [o['recusado'] for o in ocs] == [False, True], ocs
    ped = lambda o: next(pp for pp in s['pedidos'] if pp['id'] == next(i for i in s['itens'] if i['id'] == o['item_id'])['pedido_id'])
    p1 = ped(ocs[0]); vend = next(u for u in s['perfis'] if u['id'] == p1['vendedor_id'])['email'].split('@')[0]
    print('motorista ok; vendedor', vend, 'pedido', p1['numero'], 'recusa no pedido', ped(ocs[1])['numero'])
    sair(pg)
    # 4) vendedor recebe aviso e vê no pedido
    entrar(pg, vend)
    pg.locator('.abas').get_by_role('button', name='Avisos').click()
    av = pg.locator('button.cartao', has_text='Problema na entrega')
    expect(av.first).to_be_visible()
    pg.screenshot(path=f'{SHOTS}/3-aviso-vendedor.png'); sem_transbordo(pg, 'avisos')
    av.first.click()
    art = pg.locator('article', has=pg.get_by_text('Problema na entrega ao cliente', exact=True)).first
    expect(art.get_by_text('Avaria no transporte')).to_be_visible()
    expect(art.get_by_text('Próximo passo: Reparo', exact=False)).to_be_visible()
    art.scroll_into_view_if_needed()
    pg.screenshot(path=f'{SHOTS}/4-pedido-vendedor.png', full_page=True); sem_transbordo(pg, 'pedido')
    with pg.expect_download() as d: art.get_by_role('button', name='PDF da ocorrência').click()
    d.value.save_as(f'{SHOTS}/ocorrencia-entrega-exemplo.pdf')
    pdf = open(f'{SHOTS}/ocorrencia-entrega-exemplo.pdf', 'rb').read(); assert pdf.startswith(b'%PDF') and b'NA ENTREGA' in pdf
    assert art.get_by_role('button', name='Registrar problema na entrega').count() == 0  # vendedor não registra
    sair(pg)
    # 5) funcionário registra reclamação depois da entrega (item interno ou externo entregue)
    entrar(pg, 'joao')
    pg.locator('.abas').get_by_role('button', name='Pedidos').click()
    pg.get_by_label('Buscar').fill(p1['numero']); pg.locator('.grade > button.cartao').first.click()
    btn = pg.get_by_role('button', name='Registrar outro problema')
    if p1['loja_id'] == 'centro':
        expect(btn.first).to_be_visible(); btn.first.click()
        expect(pg.get_by_role('dialog', name='Registrar problema na entrega')).to_be_visible()
        pg.screenshot(path=f'{SHOTS}/5-problema-depois-da-entrega.png', full_page=True); pg.keyboard.press('Escape')
    print('erros de página:', erros)
    assert not erros
