/* eslint-disable testing-library/no-node-access, testing-library/no-unnecessary-act -- Verify native mobile communication links. */
import React from 'react';
import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import PhoneActions, { dialNumber } from './PhoneActions';
jest.mock('i18n', () => ({ useLanguage: () => ({ t: text => text }) }));
test('phone actions normalize Persian and Arabic digits for native call and SMS links without navigating the row', () => {
  const container = document.createElement('div'), onRow = jest.fn();
  document.body.appendChild(container);
  try {
    act(() => { ReactDOM.render(<div onClick={onRow}><PhoneActions value="+۹۰ (۵۵۵) ۱۲۳-۴۵۶۷" /></div>, container); });
    const call = container.querySelector('a[aria-label^="Call"]'), message = container.querySelector('a[aria-label^="Send SMS"]');
    expect(call.getAttribute('href')).toBe('tel:+905551234567');
    expect(message.getAttribute('href')).toBe('sms:+905551234567');
    act(() => Simulate.click(message)); expect(onRow).not.toHaveBeenCalled();
    expect(dialNumber('٠٩١٢٣٤٥٦٧٨٩')).toBe('09123456789');
    expect(dialNumber('javascript:alert(1)')).toBe(''); expect(dialNumber('')).toBe('');
  } finally { act(() => { ReactDOM.unmountComponentAtNode(container); }); container.remove(); }
});
