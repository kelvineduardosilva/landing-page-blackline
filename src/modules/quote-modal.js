import { setupDialog } from './dialog.js';

export function initQuote() {
  const dialog = document.querySelector('#quote-dialog');
  const form = dialog.querySelector('form');
  const { customer, vehicle, year, service } = form.elements;
  const fields = [customer, vehicle, year];
  const output = dialog.querySelector('.quote-output');
  const status = dialog.querySelector('.quote-output__status');
  const message = dialog.querySelector('.quote-output__message');
  let previewVersion = 0;

  function showError(field, text = '') {
    const error = document.getElementById(field.getAttribute('aria-describedby'));
    if (text) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    error.textContent = text;
    error.hidden = !text;
  }

  function clearPreview() {
    previewVersion += 1;
    output.hidden = true;
    message.textContent = '';
    status.textContent = '';
  }

  function reset() {
    form.reset();
    fields.forEach((field) => showError(field));
    clearPreview();
  }

  const quote = setupDialog(dialog, { onClose: reset });
  document.querySelectorAll('[data-quote]').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      reset();
      service.value = trigger.dataset.quote;
      quote.open(trigger);
    });
  });

  form.addEventListener('input', (event) => {
    if (fields.includes(event.target) && event.target.hasAttribute('aria-invalid')) showError(event.target);
    if (!output.hidden) clearPreview();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = customer.value.trim();
    const model = vehicle.value.trim();
    const entry = year.value.trim();
    const latest = new Date().getFullYear() + 1;
    const badYear = entry && (!/^\d{4}$/.test(entry) || Number(entry) < 1886 || Number(entry) > latest);
    const errors = [
      name ? '' : 'Informe seu nome.',
      model ? '' : 'Informe o modelo do veículo.',
      badYear ? `Informe um ano entre 1886 e ${latest}.` : '',
    ];
    fields.forEach((field, i) => showError(field, errors[i]));
    const firstInvalid = errors.findIndex(Boolean);
    if (firstInvalid !== -1) {
      clearPreview();
      fields[firstInvalid].focus();
      return;
    }

    previewVersion += 1;
    status.textContent = '';
    const request = service.value
      ? `solicitar um orçamento para ${service.selectedOptions[0].textContent.toLocaleLowerCase('pt-BR').replace('ppf', 'PPF')}`
      : 'receber orientação sobre o tratamento ideal para meu veículo';
    message.textContent = `Olá! Meu nome é ${name}. Gostaria de ${request}. Meu veículo é um ${model}${entry ? `, ano ${entry}` : ''}.`;
    output.hidden = false;
    const heading = output.querySelector('h3');
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'nearest' });
  });

  dialog.querySelector('[data-copy]').addEventListener('click', async () => {
    const version = previewVersion;
    let feedback;
    try {
      await navigator.clipboard.writeText(message.textContent);
      feedback = 'Mensagem copiada.';
    } catch {
      feedback = 'Não foi possível copiar. Você pode selecionar e copiar o texto da prévia.';
    }
    if (dialog.open && version === previewVersion) status.textContent = feedback;
  });
}
