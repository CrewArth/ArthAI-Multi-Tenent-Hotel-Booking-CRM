import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import {
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Loader2,
  MoreHorizontal,
  Plus,
  Receipt,
  Smartphone,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import api from '../../utils/api';
import { PAYMENT_METHODS, DEFAULT_PAYMENT_METHOD } from '../../common/paymentMethods.js';
import { startRazorpayCheckout } from '../../features/payment-gateway/loadRazorpay.js';
import '../../features/checkout/checkout.css';

const RAZORPAY_METHOD = 'Online (Razorpay)';
const checkoutPaymentMethods = [...PAYMENT_METHODS, RAZORPAY_METHOD];
const steps = ['Stay summary', 'Extras and charges', 'Payment'];

const METHOD_ICONS = {
  Cash: Banknote,
  'Debit Card': CreditCard,
  'Credit Card': CreditCard,
  UPI: Smartphone,
  'Bank Transfer': Building2,
  Other: MoreHorizontal,
  [RAZORPAY_METHOD]: Zap,
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const currency = (value) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value || 0);

const compressLogo = (dataUrl, maxSize = 120) => {
  if (!dataUrl) return Promise.resolve(null);
  if (typeof dataUrl === 'string' && (dataUrl.startsWith('http://') || dataUrl.startsWith('https://'))) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png', 0.85));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch {
      resolve(dataUrl);
    }
  });
};

const PaymentPage = ({ isOpen = false, onClose, bookingId: bookingIdProp, onInvoiceGenerated, initialPaymentAmount }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const bookingId = bookingIdProp || location.state?.bookingId;

  const [activeStep, setActiveStep] = useState(1);
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [extras, setExtras] = useState([{ name: '', quantity: '1', unitPrice: '0', total: 0 }]);
  const [paymentMethod, setPaymentMethod] = useState(DEFAULT_PAYMENT_METHOD);
  const [paymentAmount, setPaymentAmount] = useState(initialPaymentAmount ? String(initialPaymentAmount) : '');
  const [taxes, setTaxes] = useState([]);
  const logoUrl = useSelector((state) => state.siteSettings.logoUrl);
  const siteName = useSelector((state) => state.siteSettings.siteName);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPaymentAmount(initialPaymentAmount ? String(initialPaymentAmount) : '');
  }, [initialPaymentAmount]);

  useEffect(() => {
    if (!bookingId) {
      setError('No booking was selected for checkout');
      setLoading(false);
      return;
    }

    const fetchBooking = async () => {
      try {
        setLoading(true);
        setError('');
        const [bookingRes, suppliesRes] = await Promise.allSettled([
          api.get(`/api/bookings/${bookingId}`),
          api.post('/api/inventory/booking/items/list', {
            bookingId,
            unbilledOnly: true,
            page: 1,
            limit: 100,
          }),
        ]);

        if (bookingRes.status === 'fulfilled') {
          setBooking(bookingRes.value.data?.booking || null);
        } else {
          throw bookingRes.reason;
        }

        if (suppliesRes.status === 'fulfilled') {
          const issues = suppliesRes.value.data?.issues || [];
          const prefilled = [];
          for (const issue of issues) {
            for (const item of issue.items || []) {
              const qty = Number(item.quantity || 0);
              const price = Number(item.price || 0);
              if (qty <= 0) continue;
              const codeSuffix = item.itemId?.itemCode ? ` (${item.itemId.itemCode})` : '';
              prefilled.push({
                name: `${item.itemId?.name || 'Inventory item'}${codeSuffix}`,
                quantity: String(qty),
                unitPrice: String(price),
                total: qty * price,
                fromInventory: true,
                itemIssueId: issue._id,
              });
            }
          }
          if (prefilled.length > 0) {
            setExtras(prefilled);
          }
        }
      } catch (err) {
        console.error(err);
        setError('Unable to load booking details for payment');
      } finally {
        setLoading(false);
      }
    };

    fetchBooking();
  }, [bookingId]);

  const nights = useMemo(() => {
    if (!booking?.checkIn || !booking?.checkOut) return 0;
    const start = new Date(booking.checkIn);
    const end = new Date(booking.checkOut);
    const diff = end.getTime() - start.getTime();
    return diff > 0 ? Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24))) : 0;
  }, [booking]);

  const nightlyRate = 2000;
  const roomCharges = nights * nightlyRate;
  const subtotal = roomCharges;

  const extrasTotal = useMemo(() => extras.reduce((sum, item) => sum + Number(item.total || 0), 0), [extras]);
  const taxableBase = subtotal + extrasTotal;
  const taxBreakdown = useMemo(() => {
    if (!Array.isArray(taxes) || taxes.length === 0) return [];
    return taxes.map((t) => ({
      _id: t._id,
      name: t.name,
      percentage: Number(t.percentage) || 0,
      amount: ((Number(t.percentage) || 0) / 100) * taxableBase,
    }));
  }, [taxes, taxableBase]);

  const taxesTotal = useMemo(() => taxBreakdown.reduce((s, i) => s + (i.amount || 0), 0), [taxBreakdown]);
  const bookingTotal = subtotal + extrasTotal + taxesTotal;
  const paymentAmountValue = Number(paymentAmount || 0);
  const remainingBalance = Math.max(0, bookingTotal - paymentAmountValue);
  const isPaymentValid = paymentAmountValue > 0 && paymentAmountValue <= bookingTotal;

  useEffect(() => {
    const fetchTaxes = async () => {
      try {
        const res = await api.post('/api/taxes/list');
        const active = (res.data.taxes || []).filter((t) => t.isActive);
        setTaxes(active);
      } catch (err) {
        console.error('Unable to fetch taxes', err);
        setTaxes([]);
      }
    };
    fetchTaxes();
  }, []);

  const updateExtra = (index, field, value) => {
    const nextExtras = extras.map((item, i) => {
      if (i !== index) return item;
      const updated = { ...item, [field]: value };
      updated.total = Number(updated.quantity || 0) * Number(updated.unitPrice || 0);
      return updated;
    });
    setExtras(nextExtras);
  };

  const addExtra = () => {
    setExtras([...extras, { name: '', quantity: '1', unitPrice: '0', total: 0 }]);
  };

  const removeExtra = (index) => {
    if (extras.length === 1) {
      setExtras([{ name: '', quantity: '1', unitPrice: '0', total: 0 }]);
      return;
    }
    setExtras(extras.filter((_, itemIndex) => itemIndex !== index));
  };

  const submitPayment = async () => {
    if (!isPaymentValid) {
      toast.error('Enter a valid payment amount that does not exceed the balance due');
      return;
    }

    try {
      setSubmitting(true);
      const invoice = {
        id: `INV-${Date.now()}`,
        bookingId,
        guestName: booking?.userId?.firstName || booking?.fullName || 'Guest',
        bookingDate: booking?.checkIn || new Date().toISOString(),
        amountPaid: paymentAmountValue,
        extrasTotal,
        taxesTotal,
        taxBreakdown,
        bookingTotal,
        outstandingBalance: remainingBalance,
        paymentMethod,
        createdAt: new Date().toISOString(),
        bookingDetails: booking,
      };

      if (paymentMethod === RAZORPAY_METHOD) {
        await startRazorpayCheckout({
          bookingId,
          amount: paymentAmountValue,
          customer: {
            name: guestName !== '—' ? guestName : 'Guest',
            email: booking?.userId?.email || '',
            contact: booking?.userId?.phone || '',
          },
          siteName: siteName || 'Hotel Booking',
          taxesTotal,
          taxBreakdown,
          invoice,
          isOutstanding: false,
        });
        setBooking((b) => ({ ...(b || {}), isCheckedOut: true }));
      } else {
        try {
          await api.post('/api/payments', {
            bookingId,
            amountPaid: paymentAmountValue,
            paymentMethod,
            taxesTotal,
            taxBreakdown,
            invoiceId: invoice.id,
            invoice,
            outstanding_payment: false,
          });
          setBooking((b) => ({ ...(b || {}), isCheckedOut: true }));
        } catch (err) {
          console.error('Failed to save payment record:', err);
          toast.warn('Payment recorded locally but failed to persist to server');
        }
      }

      const compressedLogo = await compressLogo(logoUrl);
      const response = await api.post(
        '/api/reports/invoice/generate',
        { invoice, logoUrl: compressedLogo },
        { responseType: 'blob' }
      );

      if (response.data?.type === 'application/json') {
        const text = await response.data.text();
        const json = JSON.parse(text);
        throw new Error(json.error || 'Could not generate invoice PDF');
      }

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${invoice.id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      toast.success('Invoice PDF generated and downloaded');
      if (onInvoiceGenerated) {
        onInvoiceGenerated(invoice);
      } else if (!isOpen) {
        setTimeout(() => {
          navigate('/admin/dashboard');
        }, 1200);
      }
    } catch (err) {
      console.error(err);
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          toast.error(json.error || 'Could not generate invoice PDF');
        } catch {
          toast.error('Could not generate invoice PDF');
        }
      } else {
        toast.error(err.response?.data?.message || err.message || 'Could not complete payment');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = () => {
    if (activeStep < steps.length) {
      setActiveStep((step) => Math.min(steps.length, step + 1));
      return;
    }
    submitPayment();
  };

  const guestName = booking
    ? `${booking.userId?.firstName || booking.fullName || ''} ${booking.userId?.lastName || ''}`.trim() || '—'
    : '—';

  const roomsLabel = booking
    ? `${Array.isArray(booking.roomIds) && booking.roomIds.length
      ? booking.roomIds.map((r) => (r?.roomNumber ? `Room ${r.roomNumber}` : '')).filter(Boolean).join(', ') || '—'
      : '—'
    }${booking.bedId?.bedNumber ? ` / Bed ${booking.bedId.bedNumber}` : ''}`
    : '—';

  const hotelName = booking?.guestHouseId?.guestHouseName || (typeof booking?.guestHouseId === 'string' ? booking.guestHouseId : '—');
  const bookingRef = booking?.bookingId || (bookingId ? String(bookingId).slice(-8).toUpperCase() : null);

  const renderStepContent = () => {
    if (loading) {
      return (
        <div className="co-state">
          <Loader2 size={16} strokeWidth={1.5} className="co-spin" />
          <span>Loading booking details</span>
        </div>
      );
    }

    if (error || !booking) {
      return (
        <div className="co-state co-state--error">
          <span>{error || 'Booking details could not be loaded'}</span>
        </div>
      );
    }

    if (activeStep === 1) {
      return (
        <div className="co-summary-groups">
          <div>
            <div className="co-section-head">
              <h2 className="co-section-title">Guest</h2>
            </div>
            <dl className="co-dl co-dl--guest">
              <div className="co-dl-item">
                <dt>Name</dt>
                <dd>{guestName}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Guests</dt>
                <dd className="co-num">{(booking.familyMembers?.length || 0) + 1}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Email</dt>
                <dd>{booking.userId?.email || '—'}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Phone</dt>
                <dd className="co-num">{booking.userId?.phone || '—'}</dd>
              </div>
            </dl>
          </div>

          <div>
            <div className="co-section-head">
              <h2 className="co-section-title">Stay</h2>
            </div>
            <dl className="co-dl co-dl--guest">
              <div className="co-dl-item">
                <dt>Property</dt>
                <dd>{hotelName}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Room and bed</dt>
                <dd>{roomsLabel}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Check in</dt>
                <dd className="co-num">{formatDate(booking.checkIn)}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Check out</dt>
                <dd className="co-num">{formatDate(booking.checkOut)}</dd>
              </div>
              <div className="co-dl-item">
                <dt>Duration</dt>
                <dd className="co-num">
                  {nights} {nights === 1 ? 'night' : 'nights'}
                </dd>
              </div>
              <div className="co-dl-item">
                <dt>Room rate</dt>
                <dd className="co-num">{currency(nightlyRate)} / night</dd>
              </div>
            </dl>
          </div>
        </div>
      );
    }

    if (activeStep === 2) {
      return (
        <div className="co-extras-list">
          <div className="co-section-head">
            <h2 className="co-section-title">Extras and charges</h2>
          </div>

          <div className="co-extra-head" aria-hidden="true">
            <span>Item</span>
            <span className="co-extra-head-right">Qty</span>
            <span className="co-extra-head-right">Unit price</span>
            <span className="co-extra-head-right">Amount</span>
            <span />
          </div>

          <div className="co-extras-scroll">
            {extras.map((item, index) => (
              <div key={index} className="co-extra-row">
                <input
                  className="co-input co-extra-name"
                  value={item.name}
                  onChange={(event) => updateExtra(index, 'name', event.target.value)}
                  placeholder="Extra bed or service"
                  aria-label="Extra item name"
                  readOnly={Boolean(item.fromInventory)}
                  title={item.fromInventory ? 'Prefilled from issued room inventory' : undefined}
                />
                <input
                  className="co-input co-input--num"
                  type="number"
                  min="1"
                  value={item.quantity}
                  onChange={(event) => updateExtra(index, 'quantity', event.target.value)}
                  aria-label="Quantity"
                  readOnly={Boolean(item.fromInventory)}
                />
                <input
                  className="co-input co-input--num"
                  type="number"
                  min="0"
                  value={item.unitPrice}
                  onChange={(event) => updateExtra(index, 'unitPrice', event.target.value)}
                  aria-label="Unit price"
                  readOnly={Boolean(item.fromInventory)}
                />
                <div className="co-extra-total">{currency(item.total || 0)}</div>
                <button
                  type="button"
                  className="co-icon-btn"
                  onClick={() => removeExtra(index)}
                  aria-label={item.fromInventory ? 'Linked to inventory' : 'Remove item'}
                  title={item.fromInventory ? 'Linked to issued inventory' : 'Remove item'}
                  disabled={Boolean(item.fromInventory)}
                  style={item.fromInventory ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                >
                  <Trash2 size={16} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>

          <button type="button" onClick={addExtra} className="co-add-row-btn">
            <Plus size={16} strokeWidth={1.5} />
            <span>Add charge</span>
          </button>
        </div>
      );
    }

    return (
      <div className="co-payment-stack">
        <div className="co-field">
          <span className="co-label">Payment method</span>
          <div className="co-method-grid">
            {checkoutPaymentMethods.map((method) => {
              const Icon = METHOD_ICONS[method] || MoreHorizontal;
              const isSelected = paymentMethod === method;
              const isGateway = method === RAZORPAY_METHOD;
              return (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`co-method-btn${isSelected ? ' co-method-btn--active' : ''}${isGateway ? ' co-method-btn--gateway' : ''}`}
                  aria-pressed={isSelected}
                >
                  <Icon size={16} strokeWidth={1.5} />
                  <span>{method}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="co-field">
          <label htmlFor="co-payment-amount" className="co-label">
            Amount received
          </label>
          <div className="co-amount-wrap">
            <span className="co-amount-prefix" aria-hidden="true">₹</span>
            <input
              id="co-payment-amount"
              type="number"
              min="0"
              max={Math.ceil(bookingTotal)}
              value={paymentAmount}
              onChange={(event) => setPaymentAmount(event.target.value)}
              placeholder="0"
              className={`co-amount-input${!isPaymentValid && paymentAmount ? ' co-amount-input--error' : ''}`}
            />
            <button
              type="button"
              className="co-full-btn"
              onClick={() => setPaymentAmount(String(Math.round(bookingTotal)))}
            >
              Pay full
            </button>
          </div>
          {!isPaymentValid && paymentAmount && (
            <span className="co-hint-error">Amount cannot exceed total due ({currency(bookingTotal)})</span>
          )}
          {isPaymentValid && remainingBalance === 0 && (
            <span className="co-hint-ok">Clears the balance in full</span>
          )}
        </div>
      </div>
    );
  };

  const content = (
    <div className="co-page">
      <header className="co-header">
        <div className="co-header-left">
          <h1 className="co-title">Checkout</h1>
          {bookingRef && <span className="co-ref-badge">{bookingRef}</span>}
        </div>
        {isOpen && onClose ? (
          <button type="button" onClick={onClose} className="co-back-btn">
            <X size={16} strokeWidth={1.5} />
            <span>Close</span>
          </button>
        ) : (
          <button type="button" onClick={() => navigate(-1)} className="co-back-btn">
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Back</span>
          </button>
        )}
      </header>

      <nav className="co-stepper" aria-label="Checkout steps">
        {steps.map((label, index) => {
          const stepNumber = index + 1;
          const isActive = stepNumber === activeStep;
          const isDone = stepNumber < activeStep;
          return (
            <React.Fragment key={label}>
              {index > 0 && <span className="co-step-divider" aria-hidden="true" />}
              <button
                type="button"
                onClick={() => setActiveStep(stepNumber)}
                disabled={loading || !booking}
                className={`co-step${isActive ? ' co-step--active' : ''}${isDone ? ' co-step--done' : ''}`}
                aria-current={isActive ? 'step' : undefined}
              >
                <span className="co-step-num">
                  {isDone ? <Check size={14} strokeWidth={2} /> : stepNumber}
                </span>
                <span>{label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      <div className="co-layout">
        <div className="co-main">
          <section className="co-card">{renderStepContent()}</section>

          <div className="co-actions">
            <button
              type="button"
              onClick={() => setActiveStep((step) => Math.max(1, step - 1))}
              disabled={activeStep === 1 || submitting}
              className="co-btn co-btn--secondary"
            >
              <ChevronLeft size={16} strokeWidth={1.5} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              onClick={handleAction}
              disabled={loading || !booking || submitting || (activeStep === steps.length && !isPaymentValid)}
              className="co-btn co-btn--primary"
            >
              {activeStep < steps.length ? (
                <>
                  <span>Continue</span>
                  <ChevronRight size={16} strokeWidth={1.5} />
                </>
              ) : submitting ? (
                <>
                  <Loader2 size={16} strokeWidth={1.5} className="co-spin" />
                  <span>Processing</span>
                </>
              ) : (
                <span>{paymentMethod === RAZORPAY_METHOD ? 'Pay with Razorpay' : 'Complete payment'}</span>
              )}
            </button>
          </div>
        </div>

        <aside className="co-folio" aria-label="Checkout folio">
          <div className="co-folio-header">
            <h2 className="co-folio-title">
              <Receipt size={16} strokeWidth={1.5} />
              <span>Summary</span>
            </h2>
            {!loading && booking && (
              <span className="co-ref-badge">
                {nights} {nights === 1 ? 'night' : 'nights'}
              </span>
            )}
          </div>

          <div className="co-folio-lines">
            <div className="co-folio-row">
              <span>Room charges</span>
              <strong>{currency(roomCharges)}</strong>
            </div>
            {extrasTotal > 0 && (
              <div className="co-folio-row">
                <span>Extras and charges</span>
                <strong>{currency(extrasTotal)}</strong>
              </div>
            )}
            <div className="co-folio-row co-folio-row--muted">
              <span>Subtotal</span>
              <strong>{currency(taxableBase)}</strong>
            </div>
            {taxBreakdown.map((t) => (
              <div key={t._id} className="co-folio-row co-folio-row--muted">
                <span>
                  {t.name} ({t.percentage}%)
                </span>
                <strong>{currency(t.amount)}</strong>
              </div>
            ))}
          </div>

          <hr className="co-folio-divider" />

          <div className="co-folio-total">
            <span>Total due</span>
            <strong>{currency(bookingTotal)}</strong>
          </div>

          {paymentAmountValue > 0 && (
            <div
              className={`co-folio-balance${remainingBalance === 0 ? ' co-folio-balance--settled' : ' co-folio-balance--due'
                }`}
            >
              <span>{remainingBalance === 0 ? 'Balance settled' : 'Remaining balance'}</span>
              <strong>{currency(remainingBalance)}</strong>
            </div>
          )}
        </aside>
      </div>
    </div>
  );

  if (isOpen) {
    return (
      <div className="co-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Checkout">
        <div className="co-modal" onClick={(event) => event.stopPropagation()}>
          {content}
        </div>
      </div>
    );
  }

  return content;
};

export default PaymentPage;
