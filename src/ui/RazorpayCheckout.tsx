import { Modal, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { CheckoutOrder } from '../data';
import { Button, Note } from './kit';

type Result = { ok: true; orderId: string; paymentId: string; signature: string } | { ok: false; message: string };

/** Razorpay's standard checkout inside a WebView. Card and UPI details go straight to Razorpay, never to EkSeEk. */
export function RazorpayCheckout({ order, onDone }: { order: CheckoutOrder | null; onDone: (r: Result) => void }) {
  if (!order) return null;
  const opts = JSON.stringify({
    key: order.keyId, amount: order.amount, currency: 'INR', name: 'EkSeEk', description: order.description,
    order_id: order.orderId, theme: { color: '#C2410C' },
  });
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F7F6F2">
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
  function post(m){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  var o = ${opts};
  o.handler = function(r){ post({ ok: true, orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }); };
  o.modal = { ondismiss: function(){ post({ ok: false, message: 'Payment cancelled' }); } };
  var rzp = new Razorpay(o);
  rzp.on('payment.failed', function(r){ post({ ok: false, message: (r.error && r.error.description) || 'Payment failed' }); });
  rzp.open();
</script></body></html>`;
  return (
    <Modal visible animationType="slide" onRequestClose={() => onDone({ ok: false, message: 'Payment cancelled' })}>
      {Platform.OS === 'web' ? (
        <View style={{ padding: 24, gap: 12 }}>
          <Note>Online payment opens in the Android app.</Note>
          <Button title="Close" onPress={() => onDone({ ok: false, message: 'Payment cancelled' })} />
        </View>
      ) : (
        <WebView
          originWhitelist={['*']}
          source={{ html, baseUrl: 'https://checkout.razorpay.com' }}
          javaScriptEnabled
          onMessage={(e) => { try { onDone(JSON.parse(e.nativeEvent.data)); } catch { onDone({ ok: false, message: 'Payment failed' }); } }}
          setSupportMultipleWindows={false}
        />
      )}
    </Modal>
  );
}
