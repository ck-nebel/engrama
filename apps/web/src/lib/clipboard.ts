/**
 * Copia um texto para a área de transferência. A API moderna só existe em contexto
 * seguro (HTTPS ou localhost); no acesso por http://IP da rede local — comum no
 * laboratório — usa-se o método antigo, com um campo de texto temporário.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // permissão negada ou API indisponível: tenta o método alternativo
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(field);
  }
}
