import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HotelSearchForm from './HotelSearchForm';
import { isoDateFromToday, isoDateAfter } from '../utils/dates';

const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({
  ...(await orig<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

const HINT = 'Check-out must be after check-in.';

function setup() {
  render(<MemoryRouter><HotelSearchForm /></MemoryRouter>);
  const checkin = screen.getByLabelText('Check-in') as HTMLInputElement;
  const checkout = screen.getByLabelText('Check-out') as HTMLInputElement;
  fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Paris' } });
  return { checkin, checkout, form: checkin.closest('form') as HTMLFormElement };
}

function setDates(checkin: HTMLInputElement, checkout: HTMLInputElement, ci: string, co: string) {
  fireEvent.change(checkin, { target: { value: ci } });
  fireEvent.change(checkout, { target: { value: co } });
}

describe('HotelSearchForm check-out hint (FR-3 / QWAC-3, OQ-6, NFR-3 / QWAC-8)', () => {
  beforeEach(() => navigate.mockClear());

  it('shows no hint and navigates with default dates', () => {
    const { form } = setup();
    expect(screen.queryByText(HINT)).toBeNull();
    fireEvent.submit(form);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toMatch(/^\/hotels\?city=Paris&checkin=.*&checkout=.*&guests=1$/);
  });

  it('shows the hint and blocks submit when check-out equals check-in', () => {
    const { checkin, checkout, form } = setup();
    const d = isoDateFromToday(10);
    setDates(checkin, checkout, d, d);
    expect(screen.getByText(HINT)).toBeTruthy();
    fireEvent.submit(form);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the hint and blocks submit when check-out is before check-in', () => {
    const { checkin, checkout, form } = setup();
    setDates(checkin, checkout, isoDateFromToday(10), isoDateFromToday(9));
    expect(screen.getByText(HINT)).toBeTruthy();
    fireEvent.submit(form);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('clears the hint and allows submit once check-out is corrected', () => {
    const { checkin, checkout, form } = setup();
    setDates(checkin, checkout, isoDateFromToday(10), isoDateFromToday(9));
    fireEvent.change(checkout, { target: { value: isoDateFromToday(12) } });
    expect(screen.queryByText(HINT)).toBeNull();
    fireEvent.submit(form);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('associates the hint with check-out via aria-describedby, aria-live and aria-invalid', () => {
    const { checkin, checkout } = setup();
    const hint = document.getElementById(checkout.getAttribute('aria-describedby') as string);
    expect(hint).not.toBeNull();
    expect(hint?.getAttribute('aria-live')).toBe('polite');
    expect(checkout.getAttribute('aria-invalid')).toBe('false');
    setDates(checkin, checkout, isoDateFromToday(10), isoDateFromToday(10));
    expect(checkout.getAttribute('aria-invalid')).toBe('true');
    expect(hint?.textContent).toBe(HINT);
  });

  it('sets the check-out min to the day after check-in and follows changes', () => {
    const { checkin, checkout } = setup();
    expect(checkout.min).toBe(isoDateAfter(checkin.value, 1));
    fireEvent.change(checkin, { target: { value: isoDateFromToday(20) } });
    expect(checkout.min).toBe(isoDateFromToday(21));
  });

  it('shows no hint when a date is empty (left to the required attribute)', () => {
    const { checkout } = setup();
    fireEvent.change(checkout, { target: { value: '' } });
    expect(screen.queryByText(HINT)).toBeNull();
    expect(checkout.required).toBe(true);
  });
});
