import DOMPurify from 'dompurify';

/**
 * O HTML de descricao, criterios e comentarios vem do Azure DevOps - ou seja,
 * de fora. Qualquer pessoa com acesso ao board poderia colar script num campo,
 * e esse HTML e renderizado para a sala inteira. Higienizamos sempre.
 */
export function sanitizeAzureHtml(html: string | null | undefined): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre',
      'ul', 'ol', 'li', 'blockquote', 'a', 'img',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr',
    ],
    ALLOWED_ATTR: ['href', 'title', 'alt', 'src', 'target', 'rel', 'colspan', 'rowspan'],
    // Imagens de anexo do Azure exigem sessao autenticada; data: cobre inline.
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|data:image\/)/i,
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
  });
}

// Links do Azure devem abrir fora da sala, nunca sequestrar a aba do jogo.
if (typeof window !== 'undefined') {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}
