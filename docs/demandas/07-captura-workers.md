# 07 · Workers e o que foi capturado

Em 15/12/2026 uma captura foi pega por um worker antigo (`vps-marcelo`). Ele gerou 15 telas repetidas com o título "15%" e sem print. O mesmo quiz, no código novo, saiu certo.

- **Versão mínima:** o worker informa a versão ao pegar trabalho, e o banco não entrega para worker antigo ou sem armazenamento no R2. O mesmo vale para ofertas sem sessão do Swipe Offers.
- **Ver o que foi capturado:** print de cada tela em tamanho grande, mídias e textos, durante e depois da captura. Sem print, dizer o motivo em vez de mostrar "imagem".
- **Oferta completa:** o link do Swipe Offers já traz os arquivos e o "Funil de Vendas" entra na fila sozinho. Na ficha, mostrar o andamento dessa captura e permitir capturar de novo.

**Pronto quando:** um worker desatualizado não pega mais nada, e dá para conferir tela por tela no Studio.

Pendência de gente: quem roda o `vps-marcelo` precisa atualizar ou desligar.
