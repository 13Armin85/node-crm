import { FiMessageSquare, FiPhone } from 'react-icons/fi';
import { useLanguage } from 'i18n';

export function dialNumber(value) {
  const ascii = String(value ?? '').normalize('NFKC')
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660)).trim();
  if (!/^[+\d\s().-]+$/.test(ascii)) return '';
  const digits = ascii.replace(/\D/g, '');
  if (digits.length < 3 || digits.length > 15) return '';
  return (ascii.startsWith('+') ? '+' : '') + digits;
}

export const isPhoneField = (name, field) => ['phone', 'tel'].includes(field?.type)
  || /^(phone|phoneNumber|mobileNumber|mobile|leadPhoneNumber|leadMobile|whatsapp)$/i.test(name || field?.name || '');

export default function PhoneActions({ value }) {
  const { t } = useLanguage();
  const number = dialNumber(value);
  if (!number) return <span dir="ltr" data-no-translate>{String(value ?? '') || '—'}</span>;
  return <span className="crm-phone-actions" onClick={event => event.stopPropagation()}>
    <a className="crm-phone-actions__number" dir="ltr" data-no-translate href={`tel:${number}`}>{String(value)}</a>
    <span className="crm-phone-actions__buttons">
      <a className="crm-phone-actions__button" href={`tel:${number}`} aria-label={`${t('Call')} ${value}`} title={t('Call')}><FiPhone aria-hidden="true" /></a>
      <a className="crm-phone-actions__button" href={`sms:${number}`} aria-label={`${t('Send SMS')} ${value}`} title={t('Send SMS')}><FiMessageSquare aria-hidden="true" /></a>
    </span>
  </span>;
}
