'use strict';
const crypto = require('crypto');

function ecpayUrlEncode(source) {
  let encoded = encodeURIComponent(source)
    .replace(/%20/g, '+')
    .replace(/~/g, '%7e')
    .replace(/'/g, '%27');
  encoded = encoded.toLowerCase();
  const replacements = { '%2d': '-', '%5f': '_', '%2e': '.', '%21': '!', '%2a': '*', '%28': '(', '%29': ')' };
  for (const [old, char] of Object.entries(replacements)) {
    encoded = encoded.split(old).join(char);
  }
  return encoded;
}

function generateCheckMacValue(params, hashKey, hashIv) {
  const filtered = Object.fromEntries(
    Object.entries(params).filter(([k]) => k !== 'CheckMacValue')
  );
  const sorted = Object.keys(filtered)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const paramStr = sorted.map(k => `${k}=${filtered[k]}`).join('&');
  const raw = `HashKey=${hashKey}&${paramStr}&HashIV=${hashIv}`;
  return crypto.createHash('sha256').update(ecpayUrlEncode(raw), 'utf8').digest('hex').toUpperCase();
}

function toMerchantTradeNo(orderId) {
  return orderId.replace(/-/g, '').slice(0, 20);
}

function formatEcpayDate(date = new Date()) {
  // MerchantTradeDate 必須是 UTC+8，格式：yyyy/MM/dd HH:mm:ss
  const tw = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return tw.toISOString().slice(0, 19).replace('T', ' ').replace(/-/g, '/');
}

function buildItemName(items) {
  return items.map(i => `${i.product_name} x${i.quantity}`).join('#').slice(0, 200);
}

function buildAioParams({ orderId, totalAmount, items }) {
  const isStaging = process.env.ECPAY_ENV !== 'production';
  const baseUrl = isStaging
    ? 'https://payment-stage.ecpay.com.tw'
    : 'https://payment.ecpay.com.tw';
  const actionUrl = `${baseUrl}/Cashier/AioCheckOut/V5`;

  const merchantId = process.env.ECPAY_MERCHANT_ID;
  const hashKey    = process.env.ECPAY_HASH_KEY;
  const hashIv     = process.env.ECPAY_HASH_IV;
  const siteBase   = process.env.BASE_URL || 'http://localhost:3001';

  const returnUrl = process.env.ECPAY_RETURN_URL || `${siteBase}/api/orders/ecpay/notify`;

  const params = {
    MerchantID:        merchantId,
    MerchantTradeNo:   toMerchantTradeNo(orderId),
    MerchantTradeDate: formatEcpayDate(),
    PaymentType:       'aio',
    TotalAmount:       String(totalAmount),
    TradeDesc:         '花卉電商訂單',
    ItemName:          buildItemName(items),
    ReturnURL:         returnUrl,
    ChoosePayment:     'Credit',
    EncryptType:       '1',
    ClientBackURL:     `${siteBase}/orders/${orderId}?payment_return=1`,
  };

  params.CheckMacValue = generateCheckMacValue(params, hashKey, hashIv);
  return { actionUrl, params };
}

async function queryTradeInfo(merchantTradeNo) {
  const isStaging = process.env.ECPAY_ENV !== 'production';
  const baseUrl = isStaging
    ? 'https://payment-stage.ecpay.com.tw'
    : 'https://payment.ecpay.com.tw';
  const url = `${baseUrl}/Cashier/QueryTradeInfo/V5`;

  const merchantId = process.env.ECPAY_MERCHANT_ID;
  const hashKey    = process.env.ECPAY_HASH_KEY;
  const hashIv     = process.env.ECPAY_HASH_IV;

  const params = {
    MerchantID:      merchantId,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp:       String(Math.floor(Date.now() / 1000)),
  };
  params.CheckMacValue = generateCheckMacValue(params, hashKey, hashIv);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });

  if (!response.ok) {
    throw new Error(`ECPay 回傳狀態碼 ${response.status}`);
  }

  const text = await response.text();
  const result = Object.fromEntries(new URLSearchParams(text));
  return { paid: result.TradeStatus === '1', rawResponse: result };
}

module.exports = { buildAioParams, queryTradeInfo, toMerchantTradeNo };
