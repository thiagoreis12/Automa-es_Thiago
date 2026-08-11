module.exports = {
  // Portal credenciado (antes do SisAmil)
  cookieAcceptButton: '#onetrust-accept-btn-handler',
  walkthroughFinishButton: '#finalizar-walktour, button[aria-label="Finalizar"]',
  loginForm: 'as-login form.form-login, .acesso-direto-login form',
  usernameInput: '#login-usuario, input[formcontrolname="username"][name="username"]',
  passwordInput: '#login-senha, input[formcontrolname="password"][name="password"]',
  submitButton: 'button.btn-login[type="submit"]',
  acessarSisAmilButton: 'button[type="submit"]:has-text("Acessar SisAmil")',

  // SisAmil (nova aba após "Acessar SisAmil")
  sisAmilBarraControles: '#divBarraControles',
  menuIcon: 'img[src*="icone_menu.png"]',
  portalPrestadorLink: 'a.item-menu#Nivel01',
  consultasRelatoriosLink: 'a.item-menu#Nivel12',
};
