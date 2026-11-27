const LANGUAGE_MARKERS = Object.freeze({
  en: ['please', 'price', 'show', 'have', 'want', 'order', 'how much', 'available', 'warranty', 'delivery'],
  rw: ['ese', 'gute', 'igiciro', 'ibicuruzwa', 'nshaka', 'shaka', 'birahari', 'nyuma', 'nta', 'murakoze'],
  sw: ['habari', 'bei', 'bidhaa', 'nina', 'nataka', 'tafadhali', 'kuna', 'ngapi', 'asante', 'wapi'],
  fr: ['bonjour', 'prix', 'produit', 'produits', 'combien', 'disponible', 'je veux', 'merci', 'garantie', 'livraison'],
});

const COPY = Object.freeze({
  en: {
    greeting: 'Hi! I can help you browse products, answer questions and place an order. What are you looking for?',
    help: 'You can ask about a product, send its name, or say "I want to order it". I can also connect you with a person.',
    noProducts: 'I could not find a matching product in the catalogue. Try another name or ask for a person.',
    askName: 'Great. What name should I put on the order?',
    askDelivery: 'Do you want pickup or delivery?',
    askAddress: 'Please send the delivery address or area.',
    askVariant: 'This product has options. Reply with the option number.',
    summaryTitle: 'Order summary',
    summaryHelp: 'Reply "quantity 2", "pickup", "delivery to ...", "change product", "confirm", or "person".',
    paymentTitle: 'Choose a payment method',
    paymentHelp: 'Reply with the number or the name. You can ask for a person at any time.',
    confirmAsk: 'Shall I place this order? Reply "confirm" or "change product".',
    paidAck: 'Thanks. I have recorded that you paid. We will verify it before marking the order paid.',
    handoff: 'I will connect you with a person now. You can continue in this same chat.',
    imageHandoff: 'I received your photo. I will connect you with a person who can review it.',
    unavailable: 'That item is no longer available. Ask me to show the current products.',
    priceChanged: 'The catalogue price changed. I updated your summary before confirmation.',
    orderStatusAsk: 'Would you like to check the status of your order?',
    bookingAskService: 'Which service would you like to book? Reply with its number.',
    bookingAskDate: 'Which date? Send YYYY-MM-DD, today, or tomorrow.',
    bookingAskSlot: 'Which time works? Reply with a number or the time.',
    bookingConfirmAsk: 'Shall I confirm this booking? Reply "confirm" to book it, or ask for a person.',
    bookingBooked: 'Your booking is confirmed. Confirmation code: {code}.',
    bookingNoServices: 'There are no services available to book right now.',
    bookingNoCustomer: 'I could not match this chat to an existing customer. I will connect you with a person.',
    bookingUnavailableSlot: 'That time is no longer available. Choose another time.',
  },
  rw: {
    greeting: 'Muraho! Nshobora kugufasha gushakira ibicuruzwa, kubisobanura no gutanga order. Ushaka iki?',
    help: 'Ushobora kubaza igiciro, kuvuga izina ry’igicuruzwa, cyangwa kuvuga "nshaka kuyisaba". Nshobora kandi kuhuza n’umuntu.',
    noProducts: 'Ntabwo nabonye igicuruzwa gihuye. Gerageza izina rindi cyangwa usabe umuntu.',
    askName: 'Ntibazima. Ni izina rya nde tandika kuri order?',
    askDelivery: 'Ushaka kuzana cyangwa koherezwa?',
    askAddress: 'Nyabuneka andika aderesi cyangwa agace ko kohereza.',
    askVariant: 'Iki gicuruzwa gifite amahitamo. Andika nimero y’ubwunze.',
    summaryTitle: 'Incamake ya order',
    summaryHelp: 'Andika "quantity 2", "kuzana", "kohereza kuri ...", "hindura igicuruzwa", "emeza", cyangwa "umuntu".',
    paymentTitle: 'Hitamo uburyo bwo kwishyura',
    paymentHelp: 'Andika nimero cyangwa izina. Ushobora gusaba umuntu igihe icyo ari cyo cyose.',
    confirmAsk: 'Nshyire iyi order? Andika "emeza" cyangwa "hindura igicuruzwa".',
    paidAck: 'Murakoze. Nanditse ko wishyura. Tuzagenzura mbere yo kwemeza ko yishyuriwe.',
    handoff: 'Ubu ndaguhuza n’umuntu. Ushobora gukomeza muri iyi nyandiko.',
    imageHandoff: 'Nabonye ifoto yawe. Ndaguhuza n’umuntu ushobora kuyisuzuma.',
    unavailable: 'Iki gicuruzwa ntabwo kiboneka ubu. Mboshe yerekana ibicuruzwa biriho.',
    priceChanged: 'Igiciro cyahindutse. Navuguruye incamake mbere yo kwemeza.',
    orderStatusAsk: 'Ushaka kumenya uko order yawe ihagaze?',
    bookingAskService: 'Ni iyi serivisi ushaka kubyaza? Andika nimero yayo.',
    bookingAskDate: 'Ni iyi tariki? Andika YYYY-MM-DD, uyu munsi, cyangwa ejo.',
    bookingAskSlot: 'Ni iyi saha ikwiriye? Andika nimero cyangwa isaha.',
    bookingConfirmAsk: 'Nemeza iyi booking? Andika "emeza" cyangwa usabe umuntu.',
    bookingBooked: 'Booking yawe yemejwe. Kode: {code}.',
    bookingNoServices: 'Nta serivisi ziboneka zo kubyaza ubu.',
    bookingNoCustomer: 'Sinabonye umukiriya uhuye niyi nyandiko. Ndaguhuza n’umuntu.',
    bookingUnavailableSlot: 'Iyo saha ntabwo ikiboneka. Hitamo indi saha.',
  },
  sw: {
    greeting: 'Habari! Naweza kukusaidia kutafuta bidhaa, kujibu maswali na kuweka oda. Unatafuta nini?',
    help: 'Unaweza kuuliza bei, kutaja jina la bidhaa, au kusema "ninunua hii". Naweza pia kukuunganisha na mtu.',
    noProducts: 'Sikupata bidhaa inayolingana. Jaribu jina lingine au uombe mtu.',
    askName: 'Sawa. Jina gani liwekwe kwenye oda?',
    askDelivery: 'Unataka kuchukua au kutumwa?',
    askAddress: 'Tafadhali tuma anwani au eneo la kutumwa.',
    askVariant: 'Bidhaa hii ina chaguo. Jibu na namba ya chaguo.',
    summaryTitle: 'Muhtasari wa oda',
    summaryHelp: 'Jibu "quantity 2", "kuchukua", "kutumwa kwa ...", "badilisha bidhaa", "thibitisha", au "mtu".',
    paymentTitle: 'Chagua njia ya kulipa',
    paymentHelp: 'Jibu na namba au jina. Unaweza kuomba mtu wakati wowote.',
    confirmAsk: 'Niweke oda hii? Jibu "thibitisha" au "badilisha bidhaa".',
    paidAck: 'Asante. Nimeandika kuwa umelipa. Tutathibitisha kabla ya kuashiria oda kama iliyolipwa.',
    handoff: 'Nitakuunganisha na mtu sasa. Unaweza kuendelea hapa hapa.',
    imageHandoff: 'Nimepokea picha yako. Nitakuunganisha na mtu aliyeisoma.',
    unavailable: 'Bidhaa hiyo haipatikani sasa. Niombe nikuonyeshe bidhaa zilizopo.',
    priceChanged: 'Bei imebadilika. Nimesasisha muhtasari kabla ya kuthibitisha.',
    orderStatusAsk: 'Unataka kujua hali ya oda yako?',
    bookingAskService: 'Unataka kuweka huduma gani? Jibu na namba yake.',
    bookingAskDate: 'Tarehe gani? Tumia YYYY-MM-DD, leo, au kesho.',
    bookingAskSlot: 'Muda gani unafaa? Jibu na namba au saa.',
    bookingConfirmAsk: 'Nithbitishe uhifadhi huu? Jibu "thibitisha" au uombe mtu.',
    bookingBooked: 'Uhifadhi wako umethibitishwa. Namba: {code}.',
    bookingNoServices: 'Hakuna huduma zinazopatikana kwa uhifadhi sasa.',
    bookingNoCustomer: 'Sikupata mteja anayehusiana na mazungumzo haya. Nitakuunganisha na mtu.',
    bookingUnavailableSlot: 'Muda huo haupatikani tena. Chagua muda mwingine.',
  },
  fr: {
    greeting: 'Bonjour ! Je peux vous aider à trouver des produits, répondre à vos questions et passer une commande. Que cherchez-vous ?',
    help: 'Vous pouvez demander un prix, donner un nom de produit ou dire « je veux commander ». Je peux aussi vous mettre en relation avec une personne.',
    noProducts: 'Je n’ai trouvé aucun produit correspondant. Essayez un autre nom ou demandez une personne.',
    askName: 'Très bien. Quel nom dois-je indiquer sur la commande ?',
    askDelivery: 'Souhaitez-vous un retrait ou une livraison ?',
    askAddress: 'Veuillez envoyer l’adresse ou la zone de livraison.',
    askVariant: 'Ce produit propose des options. Répondez avec le numéro de l’option.',
    summaryTitle: 'Récapitulatif de la commande',
    summaryHelp: 'Répondez « quantité 2 », « retrait », « livraison à ... », « changer de produit », « confirmer » ou « personne ».',
    paymentTitle: 'Choisissez un moyen de paiement',
    paymentHelp: 'Répondez avec le numéro ou le nom. Vous pouvez demander une personne à tout moment.',
    confirmAsk: 'Dois-je passer cette commande ? Répondez « confirmer » ou « changer de produit ».',
    paidAck: 'Merci. J’ai noté votre paiement. Nous le vérifierons avant de marquer la commande comme payée.',
    handoff: 'Je vous mets en relation avec une personne maintenant. Vous pouvez continuer dans ce même chat.',
    imageHandoff: 'J’ai reçu votre photo. Je vous mets en relation avec une personne qui pourra l’examiner.',
    unavailable: 'Ce produit n’est plus disponible. Demandez-moi les produits actuels.',
    priceChanged: 'Le prix a changé. J’ai mis à jour le récapitulatif avant confirmation.',
    orderStatusAsk: 'Souhaitez-vous connaître le statut de votre commande ?',
    bookingAskService: 'Quel service souhaitez-vous réserver ? Répondez avec son numéro.',
    bookingAskDate: 'Quelle date ? Utilisez AAAA-MM-JJ, aujourd’hui ou demain.',
    bookingAskSlot: 'Quel horaire vous convient ? Répondez avec un numéro ou l’heure.',
    bookingConfirmAsk: 'Dois-je confirmer cette réservation ? Répondez « confirmer » ou demandez une personne.',
    bookingBooked: 'Votre réservation est confirmée. Code : {code}.',
    bookingNoServices: 'Aucun service n’est disponible à la réservation pour le moment.',
    bookingNoCustomer: 'Je n’ai pas trouvé de client existant pour cette conversation. Je vous mets en relation avec une personne.',
    bookingUnavailableSlot: 'Cet horaire n’est plus disponible. Choisissez un autre horaire.',
  },
});

const BUSINESS_PERSONAS = Object.freeze({
  retail: Object.freeze({
    greeting: 'Hi! I can help you find products, check prices and place an order. What are you looking for?',
    help: 'Ask about a product, send its name, or say "I want to order it". I can also connect you with a person.',
  }),
  wholesale: Object.freeze({
    greeting: 'Hi! I can help with bulk prices, product details and orders for your business. What do you need today?',
    help: 'Tell me the product and quantity. I can check the catalogue and current terms, or connect you with our sales team.',
    noProducts: 'I could not find a matching product. Send another name or ask for our sales team.',
  }),
  distribution: Object.freeze({
    greeting: 'Hi! I can help verify products, order status and business details. What would you like to check?',
    help: 'Ask about a product, an order status, or ask for our team to help with suppliers and delivery.',
    noProducts: 'I could not find that in our records. Ask for our team and we will help directly.',
  }),
  service: Object.freeze({
    greeting: 'Hi! I can help you book a service, check available times and confirm your appointment. Which service do you need?',
    help: 'Tell me the service you need, or send "book" to see available options. I can also connect you with a person.',
    noProducts: 'We do not sell products here. Send "book" to see the services you can book.',
    askName: 'Which name should we put on this booking?',
    imageHandoff: 'I received your photo. I will connect you with a person who can review it.',
  }),
});

const PAYMENT_LABELS = Object.freeze({
  mtn_momo: 'MTN Mobile Money',
  airtel_money: 'Airtel Money',
  bank_transfer: 'Bank transfer',
  pay_at_shop: 'Pay at shop',
});

const STATUS_MESSAGES = Object.freeze({
  confirmed: 'Your order {number} has been confirmed.',
  processing: 'Your order {number} is being prepared.',
  ready: 'Your order {number} is ready for collection or delivery.',
  completed: 'Your order {number} is complete. Thank you.',
  cancelled: 'Your order {number} was cancelled.',
});

const GRAPH_API_VERSION = 'v25.0';

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 4000);
}

function lower(value) {
  return normalizeText(value).toLowerCase();
}

function unwrapRpc(data) {
  if (Array.isArray(data)) return data[0] ?? null;
  return data ?? null;
}

function copyFor(language, businessType = null) {
  const base = COPY[language] ?? COPY.en;
  const normalized = String(businessType ?? '').trim().toLowerCase();
  const overlay = BUSINESS_PERSONAS[normalized];
  return overlay ? { ...base, ...overlay } : base;
}

function flowPolicy(context) {
  const settings = context?.settings ?? {};
  if (!settings.modules) {
    return {
      products: true,
      checkout: true,
      payments: true,
      bookings: true,
      images: true,
    };
  }

  const businessType = String(settings.business_type ?? 'retail').trim().toLowerCase();
  const modules = settings.modules ?? {};
  return {
    products: ['retail', 'wholesale', 'distribution'].includes(businessType),
    checkout: modules.storefront === true,
    payments: modules.storefront === true,
    bookings: businessType === 'service' && modules.bookings === true,
    images: businessType === 'retail' && modules.image_search === true,
  };
}

function detectLanguage(value) {
  const text = lower(value);
  let best = 'en';
  let bestCount = 0;

  for (const [language, markers] of Object.entries(LANGUAGE_MARKERS)) {
    const count = markers.reduce((total, marker) => (
      total + (text.includes(marker) ? 1 : 0)
    ), 0);
    if (count > bestCount) {
      best = language;
      bestCount = count;
    }
  }

  return best;
}

function formatMoney(amount, currency) {
  const code = String(currency || 'RWF').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: code === 'RWF' ? 0 : 2,
    }).format(Number(amount) || 0);
  } catch {
    return `${code} ${Number(amount || 0).toFixed(code === 'RWF' ? 0 : 2)}`;
  }
}

function isGreeting(text) {
  return /^(hi|hello|hey|good morning|good afternoon|good evening|muraho|habari|bonjour|salut)\b/i.test(text);
}

function isHelpIntent(text) {
  return /\b(help|what can you do|how does this work|ubufasha|msaada|aidez|comment ça marche)\b/i.test(text);
}

function isHumanIntent(text) {
  return /\b(human|agent|person|representative|staff|call me|talk to someone|real person|umuntu|umukozi|mtu|mfuatilie|personne|conseiller|parler à quelqu'un)\b/i.test(text);
}

function isOrderStatusIntent(text) {
  return /\b(order status|track my order|where is my order|status ya order|hali ya oda|statut de ma commande)\b/i.test(text);
}

function isBuyIntent(text) {
  if (isOrderStatusIntent(text)) return false;
  return /\b(i want|i'll take|i will take|buy it|buy this|order it|order this|place an order|nshaka|nshaka kuyisaba|nataka|ninunua|je veux|je prends|je veux commander|commander)\b/i.test(text);
}

function isConfirmIntent(text) {
  return /^(yes|yeah|yep|confirm|proceed|okay|ok|go ahead|sure|yego|ndiyo|sawa|oui|d'accord|confirmé)\b/i.test(text)
    || /\b(please proceed|go ahead and place)\b/i.test(text);
}

function isQuantityIntent(text) {
  return /\b(qty|quantity|make it|change to|set to)\b/i.test(text)
    || /^\d{1,3}$/.test(text);
}

function parseQuantity(text) {
  const named = lower(text).match(/(?:qty|quantity|number|make it|change to|set to)\D{0,12}(\d{1,3})/);
  if (named) return Math.min(100, Math.max(1, Number(named[1])));
  const plain = lower(text).match(/^(\d{1,3})$/);
  if (plain) return Math.min(100, Math.max(1, Number(plain[1])));
  return null;
}

function parseDelivery(text) {
  if (/\b(pickup|pick up|collect|collect it|gufata|kuzana|kuchukua|retirer|retrait)\b/i.test(text)) return 'pickup';
  if (/\b(delivery|deliver|send it|ship|kohereza|kutumwa|livraison|livrer)\b/i.test(text)) return 'delivery';
  return null;
}

function parseAddress(text) {
  const match = normalizeText(text).match(/^(?:address|deliver to|send to|location|city|kohereza kuri|kutumwa kwa|livraison à|adresse)\s*[:-]?\s*(.+)$/i);
  return match ? normalizeText(match[1]).slice(0, 500) : null;
}

function isChangeProductIntent(text) {
  return /\b(change product|different product|show products|other products|hindura igicuruzwa|badilisha bidhaa|changer de produit|voir les produits)\b/i.test(text);
}

function isPaidClaim(text) {
  return /\b(paid|payment sent|i have paid|transfer done|nishyura|nimetuma|j'ai payé|payé|virement fait)\b/i.test(text);
}

function isBookingIntent(text) {
  return /\b(book|booking|bookings|appointment|appointments|reserve|reservation|schedule|services available|available services|list services|show services|availability|available slots|time slots|kubyaza|kubika|rezerwacja|kuweka|hifadhi|réserver|réservation|disponibilité|créneaux)\b/i.test(text);
}

function parseBookingDate(text) {
  const value = normalizeText(text);
  const iso = value.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) {
    const parsed = new Date(`${iso[1]}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso[1]) {
      return iso[1];
    }
  }

  const normalized = lower(value);
  let offset = null;
  if (/\b(today|aujourd hui|aujourdhui|leo|malengo)\b/.test(normalized)) offset = 0;
  if (/\b(tomorrow|demain|ejo|kesho)\b/.test(normalized)) offset = 1;
  if (offset === null) return null;

  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function parseBookingSlot(text, slots) {
  const value = normalizeText(text);
  const plain = value.match(/^(\d{1,2})$/);
  const available = (Array.isArray(slots) ? slots : []).filter((slot) => slot?.available);

  if (plain) {
    return available[Number(plain[1]) - 1] ?? null;
  }

  const time = value.match(/\b([01]\d|2[0-3]):([0-5]\d)\b/);
  if (time) {
    return available.find((slot) => String(slot.startsAt ?? '').slice(11, 16) === `${time[1]}:${time[2]}`) ?? null;
  }

  return null;
}

function formatBookingTime(value) {
  const text = String(value ?? '');
  return /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)
    ? `${text.slice(0, 10)} ${text.slice(11, 16)} UTC`
    : text;
}

function extractReference(text) {
  const match = String(text ?? '').match(/\b([A-Z0-9]{6,24})\b/);
  return match ? match[1] : null;
}

function isProductQuestion(text) {
  return /\?/.test(text)
    || /\b(price|cost|how much|warranty|guarantee|available|stock|description|features|specs|color|size|igiciro|birahari|garanti|bei|garantie|disponible|combien|caractéristiques)\b/i.test(text);
}

function paymentMethods(settings) {
  const values = Array.isArray(settings?.payment_methods) ? settings.payment_methods : ['pay_at_shop'];
  return values.filter((method) => PAYMENT_LABELS[method]);
}

function paymentMethodFromText(text, methods) {
  const normalized = lower(text);
  const plain = normalized.match(/^(\d{1,2})$/);
  if (plain) {
    const selected = methods[Number(plain[1]) - 1];
    if (selected) return selected;
  }

  if (/\b(mtn|momo|mtn momo|mtn money)\b/.test(normalized) && methods.includes('mtn_momo')) return 'mtn_momo';
  if (/\b(airtel|airtel money)\b/.test(normalized) && methods.includes('airtel_money')) return 'airtel_money';
  if (/\b(bank|transfer|bank transfer)\b/.test(normalized) && methods.includes('bank_transfer')) return 'bank_transfer';
  if (/\b(pay at shop|cash|pay in shop|at the shop|pickup pay)\b/.test(normalized) && methods.includes('pay_at_shop')) return 'pay_at_shop';
  return null;
}

function paymentOptionsText(methods, copy) {
  const lines = [copy.paymentTitle];
  methods.forEach((method, index) => {
    lines.push(`${index + 1}. ${PAYMENT_LABELS[method]}`);
  });
  lines.push('', copy.paymentHelp);
  return lines.join('\n');
}

function productLine(product, index) {
  const price = product.priceFrom && product.maxPrice ? product.maxPrice : product.price;
  const availability = product.availability === 'out_of_stock' ? 'Out of stock' : 'Available';
  return `${index}. ${product.name} - ${formatMoney(price, product.currency)} (${availability})`;
}

function variantPrice(product, variantId) {
  const variant = (product.variants ?? []).find((item) => item.id === variantId);
  if (variant) return Number(variant.price ?? product.price ?? 0);
  return Number(product.price ?? 0);
}

function buildSummary(product, session, copy, settings) {
  const quantity = Number(session.quantity ?? 1);
  const variant = (product.variants ?? []).find((item) => item.id === session.selected_variant_id);
  const unitPrice = variantPrice(product, session.selected_variant_id);
  const deliveryFee = session.delivery_method === 'delivery' ? Number(settings?.delivery_fee ?? 0) : 0;
  const total = (unitPrice * quantity) + deliveryFee;
  const delivery = session.delivery_method === 'pickup'
    ? 'Pickup'
    : session.delivery_address
      ? `Delivery to ${session.delivery_address}`
      : 'Delivery (address needed)';

  return [
    copy.summaryTitle,
    `Product: ${product.name}${variant ? ` (${variant.name})` : ''}`,
    `Quantity: ${quantity}`,
    `Delivery: ${delivery}`,
    `Estimated total: ${formatMoney(total, product.currency)}`,
    '',
    copy.summaryHelp,
  ].join('\n');
}

function answerProductQuestion(product, text, copy, settings) {
  const normalized = lower(text);

  if (/\b(warranty|guarantee|garanti|garantie)\b/.test(normalized)) {
    const entry = Object.entries(product.attributes ?? {}).find(([name]) => (
      /\b(warranty|guarantee|garanti|garantie)\b/i.test(name)
    ));
    if (!entry) return 'I cannot confirm a warranty from the product records. Ask for a person to verify it.';
    return `Warranty: ${entry[1]}`;
  }

  if (/\b(price|cost|how much|igiciro|bei|prix|combien)\b/.test(normalized)) {
    return `The catalogue price is ${formatMoney(product.price, product.currency)}.`;
  }

  if (/\b(available|stock|birahari|kuna|disponible)\b/.test(normalized)) {
    return product.availability === 'out_of_stock'
      ? 'This item is currently out of stock in the catalogue.'
      : 'This item is available in the catalogue.';
  }

  if (/\b(delivery|deliver|kohereza|kutumwa|livraison)\b/.test(normalized)) {
    return `Delivery can be arranged. The configured delivery fee is ${formatMoney(settings?.delivery_fee ?? 0, product.currency)}. Send your address to continue.`;
  }

  if (product.description) return product.description;

  const attributes = Object.entries(product.attributes ?? {})
    .slice(0, 4)
    .map(([name, value]) => `${name}: ${value}`);
  if (attributes.length) return attributes.join('\n');

  return copy.help;
}

function extractInboundMessages(payload) {
  const messages = [];
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value ?? {};
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const contactsByName = new Map(
        contacts
          .filter((contact) => contact?.wa_id)
          .map((contact) => [String(contact.wa_id), normalizeText(contact?.profile?.name)]),
      );
      const incoming = Array.isArray(value.messages) ? value.messages : [];

      for (const message of incoming) {
        if (!message?.id || !message?.from) continue;
        const body = normalizeText(message?.text?.body ?? message?.image?.caption ?? '');
        if (!body && message?.type !== 'image') continue;

        messages.push({
          id: String(message.id),
          from: String(message.from),
          type: String(message.type ?? 'text'),
          text: body,
          imageId: normalizeText(message?.image?.id),
          timestamp: message.timestamp ?? null,
          displayName: contactsByName.get(String(message.from)) ?? '',
          phoneNumberId: normalizeText(value?.metadata?.phone_number_id),
          wabaId: normalizeText(entry?.id),
        });
      }
    }
  }

  return messages;
}

async function rpc(client, name, params) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message || 'The WhatsApp commerce request failed.');
  return data;
}

async function selectOne(client, table, filters, columns = '*') {
  let query = client.from(table).select(columns);
  for (const [column, value] of Object.entries(filters)) {
    query = query.eq(column, value);
  }
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message || `Could not load ${table}.`);
  return data;
}

async function updateOne(client, table, id, patch) {
  const { data, error } = await client
    .from(table)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message || `Could not update ${table}.`);
  return data;
}

async function getStoredInbound(client, messageId) {
  const { data, error } = await client
    .from('communication_messages')
    .select('id, business_id, conversation_id, connection_id, text_content, metadata')
    .eq('provider_message_id', messageId)
    .eq('direction', 'inbound')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Could not load the inbound WhatsApp message.');
  return data;
}

async function getSession(client, conversationId) {
  return selectOne(client, 'whatsapp_commerce_sessions', {
    conversation_id: conversationId,
  });
}

async function ensureSession(client, context, language, messageId) {
  const existing = await getSession(client, context.conversation_id);
  if (existing) return existing;

  const { data, error } = await client
    .from('whatsapp_commerce_sessions')
    .insert({
      business_id: context.business_id,
      conversation_id: context.conversation_id,
      connection_id: context.connection_id,
      state: 'browsing',
      language,
      last_inbound_message_id: messageId,
      metadata: {
        lastNotifiedStatus: null,
        businessType: context.settings?.business_type ?? 'retail',
      },
    })
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message || 'Could not create the WhatsApp commerce session.');
  return data;
}

async function updateSession(client, session, patch, metadataPatch = {}) {
  const currentMetadata = session?.metadata && typeof session.metadata === 'object'
    ? session.metadata
    : {};
  return updateOne(client, 'whatsapp_commerce_sessions', session.id, {
    ...patch,
    metadata: { ...currentMetadata, ...metadataPatch },
  });
}

async function postGraph(context, payload, options) {
  const version = options?.graphApiVersion || GRAPH_API_VERSION;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(options?.timeoutMs ?? 20000));

  try {
    const response = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(context.phone_number_id)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${context.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
        signal: controller.signal,
      },
    );

    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(result?.error?.message || 'Meta rejected the WhatsApp message.');
    }

    const providerMessageId = result?.messages?.[0]?.id;
    if (!providerMessageId) {
      throw new Error('Meta accepted the message but did not return a message id.');
    }
    return providerMessageId;
  } finally {
    clearTimeout(timeout);
  }
}

async function queueOutbound(client, conversationId, text, metadata) {
  const result = await rpc(client, 'whatsapp_commerce_queue_outbound', {
    p_conversation_id: conversationId,
    p_text_content: text,
    p_client_request_id: crypto.randomUUID(),
    p_metadata: metadata ?? {},
  });
  return unwrapRpc(result);
}

async function sendText(client, context, text, options = {}) {
  const body = normalizeText(text).slice(0, 4000);
  if (!body) return null;

  const queued = await queueOutbound(client, context.conversation_id, body, options.metadata ?? {});
  if (!queued || queued.duplicate) return queued?.provider_message_id ?? null;

  try {
    const providerMessageId = await postGraph(context, {
      to: queued.recipient ?? context.recipient,
      type: 'text',
      text: { preview_url: false, body },
    }, options);

    await rpc(client, 'whatsapp_commerce_finalize_outbound', {
      p_message_id: queued.message_id,
      p_provider_message_id: providerMessageId,
      p_status: 'sent',
      p_metadata: { source: 'whatsapp_commerce' },
    });
    return providerMessageId;
  } catch (error) {
    await rpc(client, 'whatsapp_commerce_fail_outbound', {
      p_message_id: queued.message_id,
      p_error_code: 'META_API_ERROR',
      p_error_message: errorMessage(error),
    });
    throw error;
  }
}

async function signedImageUrl(client, path) {
  if (!path || String(path).startsWith('cloudinary:')) return null;
  const { data, error } = await client
    .storage
    .from('product-images')
    .createSignedUrl(path, 3600);
  if (error) return null;
  return data?.signedUrl ?? null;
}

async function sendProductPhoto(client, context, product, options = {}) {
  const image = (product.images ?? []).find((item) => item.isPrimary) ?? product.images?.[0];
  if (!image?.path) return;

  const link = await signedImageUrl(client, image.path);
  if (!link) return;

  const caption = normalizeText(`${product.name}${product.price != null ? ` - ${formatMoney(product.price, product.currency)}` : ''}`).slice(0, 1000);
  const queued = await queueOutbound(client, context.conversation_id, `Sent product photo: ${product.name}`, {
    source: 'whatsapp_commerce',
    kind: 'product_photo',
    productId: product.id,
  });
  if (!queued || queued.duplicate) return;

  try {
    const providerMessageId = await postGraph(context, {
      to: queued.recipient ?? context.recipient,
      type: 'image',
      image: { link, caption },
    }, options);

    await rpc(client, 'whatsapp_commerce_finalize_outbound', {
      p_message_id: queued.message_id,
      p_provider_message_id: providerMessageId,
      p_status: 'sent',
      p_metadata: {
        source: 'whatsapp_commerce',
        kind: 'product_photo',
        productId: product.id,
      },
    });
  } catch (error) {
    await rpc(client, 'whatsapp_commerce_fail_outbound', {
      p_message_id: queued.message_id,
      p_error_code: 'META_API_ERROR',
      p_error_message: errorMessage(error),
    });
  }
}

async function enqueueNotification(client, params) {
  await rpc(client, 'whatsapp_commerce_enqueue_notification', {
    p_business_id: params.businessId,
    p_conversation_id: params.conversationId ?? null,
    p_order_id: params.orderId ?? null,
    p_channel: params.channel ?? 'inbox',
    p_event_type: params.eventType,
    p_recipient: params.recipient ?? null,
    p_subject: params.subject ?? null,
    p_body: params.body,
    p_idempotency_key: params.idempotencyKey,
    p_metadata: params.metadata ?? {},
  });
}

async function notifySeller(client, context, eventType, subject, body, messageId, orderId = null) {
  await enqueueNotification(client, {
    businessId: context.business_id,
    conversationId: context.conversation_id,
    orderId,
    channel: 'inbox',
    eventType,
    subject,
    body,
    idempotencyKey: `whatsapp:${messageId}:${eventType}`,
  });

  const email = context.settings?.notification_email;
  const notifyOnPayment = context.settings?.notify_on_payment !== false;
  const notifyOnOrder = context.settings?.notify_on_order !== false;
  const shouldEmail = Boolean(email) && (
    eventType === 'payment_requested' ? notifyOnPayment : notifyOnOrder
  );
  if (!shouldEmail) return;

  await enqueueNotification(client, {
    businessId: context.business_id,
    conversationId: context.conversation_id,
    orderId,
    channel: 'email',
    eventType,
    recipient: email,
    subject,
    body,
    idempotencyKey: `whatsapp:${messageId}:${eventType}:email`,
  });
}

async function searchProducts(client, businessId, query) {
  const result = await rpc(client, 'ai_search_products', {
    p_business_id: businessId,
    p_query: query,
    p_limit: 5,
  });
  const data = unwrapRpc(result);
  return Array.isArray(data?.products) ? data.products : [];
}

async function getProduct(client, businessId, productId) {
  const products = await searchProducts(client, businessId, productId);
  return products.find((item) => item.id === productId) ?? products[0] ?? null;
}

async function getStoreSlug(client, businessId) {
  const store = await selectOne(client, 'stores', {
    business_id: businessId,
    status: 'active',
  }, 'slug');
  return store?.slug ?? null;
}

async function resolveBookingCustomer(client, context) {
  const result = await rpc(client, 'self_service_resolve_booking_customer', {
    p_business_id: context.business_id,
    p_conversation_id: context.conversation_id,
    p_customer_id: null,
    p_phone: context.customer_phone ?? null,
  });
  return unwrapRpc(result);
}

async function listBookingServices(client, businessId) {
  const result = await rpc(client, 'self_service_list_booking_services', {
    p_business_id: businessId,
  });
  const data = unwrapRpc(result);
  return Array.isArray(data?.services) ? data.services : [];
}

async function checkBookingAvailability(client, businessId, offerId, date) {
  const result = await rpc(client, 'self_service_check_booking_availability', {
    p_business_id: businessId,
    p_offer_id: offerId,
    p_date: date,
  });
  const data = unwrapRpc(result);
  return Array.isArray(data?.slots) ? data.slots : [];
}

async function createBooking(client, context, draft, confirmationText, messageId) {
  const result = await rpc(client, 'self_service_create_booking', {
    p_business_id: context.business_id,
    p_offer_id: draft.serviceId,
    p_customer_id: draft.customerId,
    p_starts_at: draft.startsAt,
    p_confirmation_text: normalizeText(confirmationText),
    p_party_size: 1,
    p_notes: null,
    p_source: 'whatsapp',
    p_idempotency_key: `whatsapp:${messageId}:booking`,
  });
  return unwrapRpc(result);
}

function bookingDraftFrom(session) {
  return session?.metadata?.bookingDraft && typeof session.metadata.bookingDraft === 'object'
    ? session.metadata.bookingDraft
    : {};
}

async function getOrder(client, businessId, orderId) {
  return selectOne(client, 'orders', {
    id: orderId,
    business_id: businessId,
  }, 'id, order_number, status, total, currency, customer_id');
}

async function requestHandoff(client, context, session, copy, reason, messageId) {
  await rpc(client, 'whatsapp_commerce_handoff', {
    p_conversation_id: context.conversation_id,
    p_reason: reason,
  });
  await updateSession(client, session, { state: 'handoff' }, {
    handoffRequested: true,
    handoffReason: reason,
  });
  await sendText(client, context, copy.handoff);
  await enqueueNotification(client, {
    businessId: context.business_id,
    conversationId: context.conversation_id,
    orderId: session.order_id ?? null,
    channel: 'inbox',
    eventType: 'handoff_requested',
    subject: 'WhatsApp customer requested a person',
    body: `${reason}\nConversation: ${context.conversation_id}`,
    idempotencyKey: `whatsapp:${messageId}:handoff`,
  });
  return { ok: true, action: 'handoff' };
}

async function notifyOrderStatuses(client, context, session) {
  if (!session.order_id) return session;

  try {
    const order = await selectOne(client, 'orders', {
      id: session.order_id,
      business_id: context.business_id,
    }, 'id, order_number, status, total, currency');
    const template = STATUS_MESSAGES[order?.status];
    if (!template || session.metadata?.lastNotifiedStatus === order.status) return session;

    const message = template.replace('{number}', order.order_number);
    await sendText(client, context, message, {
      metadata: { source: 'whatsapp_commerce', kind: 'order_status', orderId: order.id },
    });

    if (context.settings?.notify_on_status !== false) {
      await enqueueNotification(client, {
        businessId: context.business_id,
        conversationId: context.conversation_id,
        orderId: order.id,
        channel: 'email',
        eventType: 'order_status',
        recipient: context.settings?.notification_email ?? null,
        subject: `Order ${order.order_number} is ${order.status}`,
        body: message,
        idempotencyKey: `whatsapp:${order.id}:${order.status}:status`,
      });
    }

    return updateSession(client, session, {}, { lastNotifiedStatus: order.status });
  } catch {
    return session;
  }
}

async function selectProduct(client, context, session, product, options = {}) {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const patch = {
    selected_product_id: product.id,
    candidates: [product],
    unit_price: variants.length ? variantPrice(product, variants[0]?.id) : Number(product.price ?? 0),
  };

  if (variants.length > 1) {
    patch.state = 'selecting_variant';
    patch.selected_variant_id = null;
  } else {
    patch.state = 'browsing';
    patch.selected_variant_id = variants[0]?.id ?? null;
  }

  const updated = await updateSession(client, session, patch);
  await sendProductPhoto(client, context, product, options);

  if (variants.length > 1) {
    const copy = copyFor(updated.language, updated.metadata?.businessType);
    const lines = [copy.askVariant];
    variants.forEach((variant, index) => {
      lines.push(`${index + 1}. ${variant.name} - ${formatMoney(variant.price ?? product.price, product.currency)}`);
    });
    await sendText(client, context, lines.join('\n'));
    return { ok: true, action: 'select_variant' };
  }

  await sendText(client, context, `${product.name}\n${formatMoney(patch.unit_price, product.currency)}\n\n${copyFor(updated.language, updated.metadata?.businessType).confirmAsk}`);
  return { ok: true, action: 'product_selected' };
}

async function handleBrowse(client, context, session, message, options) {
  const text = normalizeText(message.text);
  const copy = copyFor(session.language, session.metadata?.businessType);
  const candidates = Array.isArray(session.candidates) ? session.candidates : [];

  if (/^\d{1,2}$/.test(text) && candidates.length) {
    const selected = candidates[Number(text) - 1];
    if (selected) return selectProduct(client, context, session, selected, options);
  }

  if (isGreeting(text) || isHelpIntent(text)) {
    const greeting = normalizeText(context.settings?.greeting) || copy.greeting;
    await sendText(client, context, `${greeting}\n\n${copy.help}`);
    return { ok: true, action: 'greeting' };
  }

  if (isBuyIntent(text) || isConfirmIntent(text)) {
    if (!flowPolicy(context).checkout) {
      if (context.settings?.handoff_enabled === false) {
        await sendText(client, context, copy.help);
        return { ok: true, action: 'checkout_unavailable' };
      }
      return requestHandoff(client, context, session, copy, 'Customer wants to order outside the self-checkout workflow', message.id);
    }

    if (session.selected_product_id) {
      const updated = await updateSession(client, session, {
        state: 'collecting_name',
        quantity: 1,
      });
      await sendText(client, context, copyFor(updated.language, updated.metadata?.businessType).askName);
      return { ok: true, action: 'collecting_name' };
    }

    if (candidates.length === 1) {
      return selectProduct(client, context, session, candidates[0], options);
    }

    await sendText(client, context, copy.help);
    return { ok: true, action: 'choose_product' };
  }

  const products = await searchProducts(client, context.business_id, text);
  if (!products.length) {
    await sendText(client, context, copy.noProducts);
    return { ok: true, action: 'no_products' };
  }

  const updated = await updateSession(client, session, {
    candidates: products.slice(0, 5),
    selected_product_id: null,
    selected_variant_id: null,
  });

  const lines = [copy.greeting];
  products.slice(0, 3).forEach((product, index) => lines.push(productLine(product, index + 1)));
  lines.push('', 'Reply with a number to see details, or ask a question about a product.');
  await sendText(client, context, lines.join('\n'));

  if (products.length === 1) {
    const selected = await selectProduct(client, context, updated, products[0], options);
    return selected;
  }

  await sendProductPhoto(client, context, products[0], options);
  return { ok: true, action: 'products_found', count: products.length };
}

async function handleVariantSelection(client, context, session, message, options) {
  const candidates = Array.isArray(session.candidates) ? session.candidates : [];
  const product = candidates.find((item) => item.id === session.selected_product_id)
    ?? await getProduct(client, context.business_id, session.selected_product_id);
  if (!product) {
    await sendText(client, context, copyFor(session.language, session.metadata?.businessType).unavailable);
    return updateSession(client, session, { state: 'browsing' });
  }

  const variants = Array.isArray(product.variants) ? product.variants : [];
  const match = lower(message.text).match(/^(\d{1,2})$/);
  const variant = match ? variants[Number(match[1]) - 1] : null;
  if (!variant) {
    const lines = [copyFor(session.language, session.metadata?.businessType).askVariant];
    variants.forEach((item, index) => {
      lines.push(`${index + 1}. ${item.name} - ${formatMoney(item.price ?? product.price, product.currency)}`);
    });
    await sendText(client, context, lines.join('\n'));
    return { ok: true, action: 'variant_prompt' };
  }

  const updated = await updateSession(client, session, {
    selected_variant_id: variant.id,
    unit_price: variantPrice(product, variant.id),
    state: 'reviewing',
  });
  const summary = buildSummary(product, updated, copyFor(updated.language, updated.metadata?.businessType), context.settings);
  await sendText(client, context, summary, options);
  return { ok: true, action: 'variant_selected' };
}

async function handleCollectingName(client, context, session, message) {
  const customerName = normalizeText(message.text).slice(0, 160);
  if (!customerName) {
    await sendText(client, context, copyFor(session.language, session.metadata?.businessType).askName);
    return { ok: true, action: 'name_prompt' };
  }

  const updated = await updateSession(client, session, {
    customer_name: customerName,
    state: 'collecting_delivery',
  });
  await sendText(client, context, copyFor(updated.language, updated.metadata?.businessType).askDelivery);
  return { ok: true, action: 'delivery_prompt' };
}

async function handleCollectingDelivery(client, context, session, message) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  const method = parseDelivery(message.text);
  const address = parseAddress(message.text);

  if (method === 'pickup') {
    const updated = await updateSession(client, session, {
      state: 'reviewing',
      delivery_method: 'pickup',
      delivery_address: null,
      city: null,
    });
    const product = await getProduct(client, context.business_id, session.selected_product_id);
    if (product) await sendText(client, context, buildSummary(product, updated, copyFor(updated.language, updated.metadata?.businessType), context.settings));
    return { ok: true, action: 'pickup_selected' };
  }

  if (address) {
    const updated = await updateSession(client, session, {
      state: 'reviewing',
      delivery_method: 'delivery',
      delivery_address: address,
    });
    const product = await getProduct(client, context.business_id, session.selected_product_id);
    if (product) await sendText(client, context, buildSummary(product, updated, copyFor(updated.language, updated.metadata?.businessType), context.settings));
    return { ok: true, action: 'address_saved' };
  }

  if (method === 'delivery' || normalizeText(message.text).length > 8) {
    const updated = await updateSession(client, session, {
      delivery_method: 'delivery',
      delivery_address: normalizeText(message.text).slice(0, 500),
      state: 'reviewing',
    });
    const product = await getProduct(client, context.business_id, session.selected_product_id);
    if (product) await sendText(client, context, buildSummary(product, updated, copyFor(updated.language, updated.metadata?.businessType), context.settings));
    return { ok: true, action: 'address_saved' };
  }

  await sendText(client, context, copy.askDelivery);
  return { ok: true, action: 'delivery_prompt' };
}

async function confirmOrder(client, context, session, message, options) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  const product = await getProduct(client, context.business_id, session.selected_product_id);
  if (!product || product.availability === 'out_of_stock') {
    await sendText(client, context, copy.unavailable);
    return { ok: true, action: 'unavailable' };
  }

  const variant = (product.variants ?? []).find((item) => item.id === session.selected_variant_id);
  if ((product.variants ?? []).length > 0 && !variant) {
    return handleVariantSelection(client, context, session, { text: '1' }, options);
  }

  const authoritativePrice = variantPrice(product, variant?.id);
  if (session.unit_price != null && Math.abs(Number(session.unit_price) - authoritativePrice) > 0.009) {
    const updated = await updateSession(client, session, {
      unit_price: authoritativePrice,
      state: 'reviewing',
    });
    await sendText(client, context, `${copy.priceChanged}\n\n${buildSummary(product, updated, copy, context.settings)}`);
    return { ok: true, action: 'price_reconfirmed' };
  }

  const storeSlug = await getStoreSlug(client, context.business_id);
  if (!storeSlug) {
    await sendText(client, context, 'This business does not have an active store yet.');
    return { ok: true, action: 'no_store' };
  }

  const items = [{
    product_id: product.id,
    ...(variant ? { variant_id: variant.id } : {}),
    quantity: Number(session.quantity ?? 1),
  }];

  const referenceRows = await rpc(client, 'create_storefront_checkout_reference', {
    p_store_slug: storeSlug,
    p_items: items,
    p_channel: 'whatsapp',
  });
  const reference = unwrapRpc(referenceRows);
  if (!reference?.reference) throw new Error('The checkout reference could not be created.');

  const phone = String(context.recipient ?? '').startsWith('+')
    ? context.recipient
    : `+${context.recipient ?? ''}`;
  const submittedRows = await rpc(client, 'submit_storefront_order', {
    p_store_slug: storeSlug,
    p_customer_name: session.customer_name || context.display_name || context.customer_name || 'WhatsApp customer',
    p_phone: phone,
    p_email: context.customer_email || null,
    p_address: session.delivery_method === 'delivery' ? session.delivery_address : null,
    p_city: session.city || null,
    p_instructions: session.instructions || null,
    p_items: items,
    p_idempotency_key: `whatsapp:${message.id}`,
    p_checkout_reference: reference.reference,
    p_channel: 'whatsapp',
  });
  const submitted = unwrapRpc(submittedRows);
  if (!submitted?.order_number) throw new Error('The order could not be created.');

  const order = submitted.order_id
    ? await getOrder(client, context.business_id, submitted.order_id)
    : await selectOne(client, 'orders', {
      business_id: context.business_id,
      order_number: submitted.order_number,
    }, 'id, order_number, status, total, currency, customer_id');

  const { error: orderUpdateError } = await client
    .from('orders')
    .update({
      source: 'whatsapp',
      channel: 'whatsapp',
      conversation_id: context.conversation_id,
    })
    .eq('id', order.id)
    .eq('business_id', context.business_id);
  if (orderUpdateError) throw new Error(orderUpdateError.message);

  const { error: eventError } = await client.from('order_events').insert({
    business_id: context.business_id,
    order_id: order.id,
    event_type: 'updated',
    summary: 'Order placed through WhatsApp',
    details: {
      channel: 'whatsapp',
      conversationId: context.conversation_id,
      productId: product.id,
      variantId: variant?.id ?? null,
      quantity: Number(session.quantity ?? 1),
    },
    actor_name: 'WhatsApp assistant',
  });
  if (eventError) console.error('WhatsApp order event could not be recorded', eventError.message);

  const methods = paymentMethods(context.settings);
  const updated = await updateSession(client, session, {
    state: methods.length ? 'awaiting_payment_method' : 'payment_requested',
    checkout_reference: reference.reference,
    order_id: order.id,
    order_number: order.order_number,
    unit_price: authoritativePrice,
  }, {
    lastNotifiedStatus: 'awaiting_business_approval',
  });

  await sendText(client, context, [
    `Order ${order.order_number} was created.`,
    `Total: ${formatMoney(submitted.total ?? order.total ?? 0, submitted.currency ?? order.currency)}`,
    '',
    methods.length ? paymentOptionsText(methods, copyFor(updated.language, updated.metadata?.businessType)) : 'A team member will contact you about payment.',
  ].join('\n'), options);

  await notifySeller(
    client,
    context,
    'order_created',
    `New WhatsApp order ${order.order_number}`,
    `${session.customer_name || context.display_name || 'WhatsApp customer'} ordered ${product.name} x${Number(session.quantity ?? 1)}.\nOrder: ${order.order_number}\nConversation: ${context.conversation_id}`,
    message.id,
    order.id,
  );

  return { ok: true, action: 'order_created', orderNumber: order.order_number };
}

async function handleReview(client, context, session, message, options) {
  const text = normalizeText(message.text);
  const copy = copyFor(session.language, session.metadata?.businessType);
  const product = await getProduct(client, context.business_id, session.selected_product_id);

  if (!product) {
    await sendText(client, context, copy.unavailable);
    return { ok: true, action: 'unavailable' };
  }

  if (isChangeProductIntent(text)) {
    const updated = await updateSession(client, session, {
      state: 'browsing',
      selected_product_id: null,
      selected_variant_id: null,
      candidates: [],
    });
    await sendText(client, context, copyFor(updated.language, updated.metadata?.businessType).help);
    return { ok: true, action: 'change_product' };
  }

  if (isQuantityIntent(text)) {
    const quantity = parseQuantity(text);
    if (!quantity) {
      await sendText(client, context, copy.summaryHelp);
      return { ok: true, action: 'quantity_prompt' };
    }
    const updated = await updateSession(client, session, { quantity });
    await sendText(client, context, buildSummary(product, updated, copy, context.settings), options);
    return { ok: true, action: 'quantity_updated' };
  }

  if (!text.includes('?') && parseDelivery(text) && !isProductQuestion(text)) {
    const method = parseDelivery(text);
    const updated = await updateSession(client, session, {
      delivery_method: method,
      ...(method === 'pickup' ? { delivery_address: null, city: null } : {}),
    });
    await sendText(client, context, buildSummary(product, updated, copy, context.settings), options);
    return { ok: true, action: 'delivery_updated' };
  }

  const address = parseAddress(text);
  if (address) {
    const updated = await updateSession(client, session, {
      delivery_method: 'delivery',
      delivery_address: address,
    });
    await sendText(client, context, buildSummary(product, updated, copy, context.settings), options);
    return { ok: true, action: 'address_updated' };
  }

  if (isConfirmIntent(text)) {
    return confirmOrder(client, context, session, message, options);
  }

  if (isProductQuestion(text)) {
    await sendText(client, context, answerProductQuestion(product, text, copy, context.settings), options);
    await sendText(client, context, buildSummary(product, session, copy, context.settings), options);
    return { ok: true, action: 'product_answer' };
  }

  await sendText(client, context, `${copy.confirmAsk}\n\n${buildSummary(product, session, copy, context.settings)}`, options);
  return { ok: true, action: 'summary_repeated' };
}

async function handlePaymentMethod(client, context, session, message, options) {
  const methods = paymentMethods(context.settings);
  const method = paymentMethodFromText(message.text, methods);
  if (!method) {
    await sendText(client, context, paymentOptionsText(methods, copyFor(session.language, session.metadata?.businessType)), options);
    return { ok: true, action: 'payment_prompt' };
  }

  const order = session.order_id ? await getOrder(client, context.business_id, session.order_id) : null;
  if (!order) {
    await sendText(client, context, 'I could not find that order. Let us connect you with a person.');
    return requestHandoff(client, context, session, copyFor(session.language, session.metadata?.businessType), 'Order missing during payment selection', message.id);
  }

  const requestId = await rpc(client, 'whatsapp_commerce_create_payment_request', {
    p_business_id: context.business_id,
    p_session_id: session.id,
    p_order_id: order.id,
    p_order_number: order.order_number,
    p_method: method,
    p_amount: Number(order.total ?? 0),
    p_currency: order.currency ?? context.settings?.currency ?? 'RWF',
    p_provider_reference: null,
    p_requested_by_message_id: message.id,
  });

  const updated = await updateSession(client, session, {
    state: 'payment_requested',
    payment_method: method,
  }, { paymentRequestId: requestId });

  const acknowledgement = method === 'pay_at_shop'
    ? `Order ${order.order_number}: please pay at the shop. We will verify the payment before marking it paid.`
    : `Order ${order.order_number}: payment request recorded for ${PAYMENT_LABELS[method]}. We will verify the provider confirmation before marking it paid.`;
  await sendText(client, context, acknowledgement, options);

  await notifySeller(
    client,
    context,
    'payment_requested',
    `Payment requested for ${order.order_number}`,
    `${PAYMENT_LABELS[method]} request recorded. Verify it before confirming payment.\nOrder: ${order.order_number}\nConversation: ${context.conversation_id}`,
    message.id,
    order.id,
  );

  return { ok: true, action: 'payment_requested', method, requestId, state: updated.state };
}

async function handlePaymentRequested(client, context, session, message, options) {
  if (isPaidClaim(normalizeText(message.text))) {
    const reference = extractReference(message.text);
    const { error } = await client
      .from('whatsapp_commerce_payment_requests')
      .update({
        status: 'verification_requested',
        provider_reference: reference,
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.payment_request_id)
      .eq('business_id', context.business_id);
    if (error) throw new Error(error.message);

    await updateSession(client, session, {}, { paymentStatus: 'verification_requested' });
    await sendText(client, context, copyFor(session.language, session.metadata?.businessType).paidAck, options);
    await notifySeller(
      client,
      context,
      'payment_claimed',
      `Payment claimed for ${session.order_number ?? 'an order'}`,
      `Customer says payment was sent. Reference: ${reference ?? 'not provided'}\nConversation: ${context.conversation_id}`,
      message.id,
      session.order_id ?? null,
    );
    return { ok: true, action: 'payment_claimed' };
  }

  await sendText(client, context, copyFor(session.language, session.metadata?.businessType).orderStatusAsk, options);
  return { ok: true, action: 'payment_pending' };
}

function bookingServiceLines(copy, services) {
  const lines = [copy.bookingAskService];
  services.forEach((service, index) => {
    const price = service.price != null ? ` - ${formatMoney(service.price, service.currency)}` : '';
    lines.push(`${index + 1}. ${service.name}${price}`);
  });
  return lines.join('\n');
}

async function startBookingFlow(client, context, session, message, options) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  let customer;

  try {
    customer = await resolveBookingCustomer(client, context);
  } catch {
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.bookingNoCustomer, options);
      return { ok: true, action: 'booking_customer_missing' };
    }
    return requestHandoff(
      client,
      context,
      session,
      copy,
      'Booking requested without an existing customer record',
      message.id,
    );
  }

  const services = await listBookingServices(client, context.business_id);
  if (!services.length) {
    await sendText(client, context, copy.bookingNoServices, options);
    return { ok: true, action: 'booking_no_services' };
  }

  const updated = await updateSession(client, session, { state: 'booking_selecting_service' }, {
    bookingServices: services,
    bookingSlots: [],
    bookingDraft: {
      customerId: customer.customerId,
      customerName: customer.name ?? context.display_name ?? null,
      serviceId: null,
      serviceName: null,
      date: null,
      startsAt: null,
    },
  });

  await sendText(client, context, bookingServiceLines(copyFor(updated.language, updated.metadata?.businessType), services), options);
  return { ok: true, action: 'booking_services', count: services.length };
}

async function handleBookingServiceSelection(client, context, session, message, options) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  const services = Array.isArray(session.metadata?.bookingServices) ? session.metadata.bookingServices : [];
  const text = normalizeText(message.text);
  const plain = text.match(/^(\d{1,2})$/);
  const service = plain
    ? services[Number(plain[1]) - 1]
    : services.find((item) => lower(item.name ?? '').includes(lower(text)));

  if (!service) {
    await sendText(client, context, bookingServiceLines(copy, services), options);
    return { ok: true, action: 'booking_service_prompt' };
  }

  const draft = { ...bookingDraftFrom(session), serviceId: service.id, serviceName: service.name, date: null, startsAt: null };
  const updated = await updateSession(client, session, { state: 'booking_selecting_date' }, {
    bookingDraft: draft,
    bookingSlots: [],
  });

  await sendText(client, context, copyFor(updated.language, updated.metadata?.businessType).bookingAskDate, options);
  return { ok: true, action: 'booking_service_selected', serviceId: service.id };
}

async function handleBookingDate(client, context, session, message, options) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  const date = parseBookingDate(message.text);
  const draft = bookingDraftFrom(session);

  if (!date || !draft.serviceId) {
    await sendText(client, context, copy.bookingAskDate, options);
    return { ok: true, action: 'booking_date_prompt' };
  }

  const allSlots = await checkBookingAvailability(
    client,
    context.business_id,
    draft.serviceId,
    date,
  );
  const slots = allSlots.filter((slot) => slot?.available);

  if (!slots.length) {
    await sendText(client, context, `${copy.bookingUnavailableSlot}\n\n${copy.bookingAskDate}`, options);
    return { ok: true, action: 'booking_no_slots' };
  }

  const lines = [copy.bookingAskSlot];
  slots.forEach((slot, index) => {
    lines.push(`${index + 1}. ${formatBookingTime(slot.startsAt)}`);
  });

  const updated = await updateSession(
    client,
    session,
    { state: 'booking_selecting_slot' },
    {
      bookingDraft: { ...draft, date },
      bookingSlots: slots,
    },
  );

  await sendText(client, context, lines.join('\n'), options);
  return { ok: true, action: 'booking_slots', count: slots.length, language: updated.language };
}

async function handleBookingSlot(client, context, session, message, options) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  const slots = Array.isArray(session.metadata?.bookingSlots) ? session.metadata.bookingSlots : [];
  const selected = parseBookingSlot(message.text, slots);

  if (!selected) {
    const lines = [copy.bookingAskSlot];
    slots.forEach((slot, index) => {
      lines.push(`${index + 1}. ${formatBookingTime(slot.startsAt)}`);
    });
    await sendText(client, context, lines.join('\n'), options);
    return { ok: true, action: 'booking_slot_prompt' };
  }

  const draft = { ...bookingDraftFrom(session), startsAt: selected.startsAt };
  const updated = await updateSession(client, session, { state: 'booking_reviewing' }, {
    bookingDraft: draft,
  });

  const summary = [
    'Booking summary',
    `Service: ${draft.serviceName ?? ''}`,
    `When: ${formatBookingTime(draft.startsAt)}`,
    `Name: ${draft.customerName ?? ''}`,
    '',
    copyFor(updated.language, updated.metadata?.businessType).bookingConfirmAsk,
  ].join('\n');

  await sendText(client, context, summary, options);
  return { ok: true, action: 'booking_reviewing', startsAt: draft.startsAt };
}

async function handleBookingReview(client, context, session, message, options) {
  const copy = copyFor(session.language, session.metadata?.businessType);
  const draft = bookingDraftFrom(session);

  if (/\b(change service|different service|show services|other services|hindura serivisi|badilisha huduma|changer de service)\b/i.test(normalizeText(message.text))) {
    return startBookingFlow(client, context, session, message, options);
  }

  if (!draft.serviceId || !draft.startsAt || !draft.customerId) {
    return startBookingFlow(client, context, session, message, options);
  }

  if (!isConfirmIntent(normalizeText(message.text))) {
    await sendText(client, context, copy.bookingConfirmAsk, options);
    return { ok: true, action: 'booking_confirm_prompt' };
  }

  try {
    const result = await createBooking(client, context, draft, message.text, message.id);
    const booking = result?.booking ?? {};
    const order = result?.order ?? {};

    await updateSession(client, session, { state: 'browsing' }, {
      bookingDraft: {},
      bookingServices: [],
      bookingSlots: [],
      lastBookingCode: booking.confirmationCode ?? null,
    });

    await sendText(
      client,
      context,
      copy.bookingBooked.replace('{code}', booking.confirmationCode ?? ''),
      options,
    );

    await notifySeller(
      client,
      context,
      'booking_created',
      `New WhatsApp booking ${booking.confirmationCode ?? ''}`,
      `${draft.serviceName ?? 'Service'} at ${formatBookingTime(draft.startsAt)} for ${draft.customerName ?? 'a customer'}. Order: ${order.orderNumber ?? 'unknown'}`,
      message.id,
      order.id ?? null,
    );

    return {
      ok: true,
      action: 'booking_created',
      bookingId: booking.id ?? null,
      confirmationCode: booking.confirmationCode ?? null,
      orderNumber: order.orderNumber ?? null,
    };
  } catch (error) {
    const detail = errorMessage(error);

    if (/existing customer/i.test(detail)) {
      if (context.settings?.handoff_enabled === false) {
        await sendText(client, context, copy.bookingNoCustomer, options);
        return { ok: true, action: 'booking_customer_missing' };
      }
      return requestHandoff(client, context, session, copy, detail, message.id);
    }

    if (/available|booked|window|time|capacity|resource/i.test(detail)) {
      await sendText(client, context, `${copy.bookingUnavailableSlot}\n\n${copy.bookingAskDate}`, options);
      await updateSession(client, session, { state: 'booking_selecting_date' }, {
        bookingDraft: { ...draft, date: null, startsAt: null },
        bookingSlots: [],
      });
      return { ok: true, action: 'booking_slot_unavailable' };
    }

    throw error;
  }
}

async function processInbound(client, message, options) {
  const stored = await getStoredInbound(client, message.id);
  if (!stored) return { ok: true, action: 'skipped', reason: 'message_not_stored' };

  const conversation = await selectOne(client, 'communication_conversations', {
    id: stored.conversation_id,
  }, 'id, business_id, status, assigned_to, metadata');
  if (!conversation) return { ok: true, action: 'skipped', reason: 'conversation_missing' };

  if (['resolved', 'archived'].includes(conversation.status) || conversation.assigned_to || conversation.status === 'assigned') {
    return { ok: true, action: 'skipped', reason: 'handoff_active' };
  }

  const contextRows = await rpc(client, 'whatsapp_commerce_send_context_v2', {
    p_conversation_id: conversation.id,
  });
  const context = unwrapRpc(contextRows);
  if (!context) return { ok: true, action: 'skipped', reason: 'send_context_missing' };
  const policy = flowPolicy(context);
  const businessType = context.settings?.business_type ?? 'retail';

  if (!context.settings?.enabled || context.settings?.auto_reply === false) {
    return { ok: true, action: 'skipped', reason: 'auto_reply_disabled' };
  }
  if (context.opted_out || !context.service_window_open) {
    return { ok: true, action: 'skipped', reason: 'cannot_send' };
  }

  const language = detectLanguage(message.text);
  let session = await ensureSession(client, context, language, message.id);
  if (session.last_inbound_message_id === message.id) {
    return { ok: true, action: 'skipped', reason: 'duplicate' };
  }

  session = await updateSession(client, session, {
    language,
    last_inbound_message_id: message.id,
  }, { businessType });
  session = await notifyOrderStatuses(client, context, session) ?? session;

  const copy = copyFor(session.language, session.metadata?.businessType);
  const text = normalizeText(message.text);

  if (message.type === 'image' || message.imageId) {
    if (!policy.images) {
      if (context.settings?.handoff_enabled === false) {
        await sendText(client, context, copy.imageHandoff, options);
        return { ok: true, action: 'image_review_unavailable' };
      }
      return requestHandoff(client, context, session, copy, 'Customer sent an image outside the image workflow', message.id);
    }
    try {
      await rpc(client, 'image_intelligence_enqueue_whatsapp_image', {
        p_business_id: context.business_id,
        p_connection_id: context.connection_id,
        p_conversation_id: conversation.id,
        p_provider_media_id: message.imageId ?? message.id,
      });
    } catch {
      return { ok: false, messageId: message.id, error: 'The image could not be queued for review.' };
    }
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.imageHandoff, options);
      return { ok: true, action: 'image_queued' };
    }
    return requestHandoff(client, context, session, copy, 'Customer sent an image requiring review', message.id);
  }

  if (message.type !== 'text' && !text) {
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.imageHandoff, options);
      return { ok: true, action: 'image_acknowledged' };
    }
    return requestHandoff(client, context, session, copy, 'Customer sent an image requiring review', message.id);
  }

  if (isHumanIntent(text)) {
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.help, options);
      return { ok: true, action: 'help' };
    }
    return requestHandoff(client, context, session, copy, 'Customer requested a person', message.id);
  }

  const bookingState = [
    'booking_selecting_service',
    'booking_selecting_date',
    'booking_selecting_slot',
    'booking_reviewing',
  ].includes(session.state);
  const wantsBooking = isBookingIntent(text) && !session.order_id;
  if (bookingState || wantsBooking) {
    if (!policy.bookings) {
      if (context.settings?.handoff_enabled === false) {
        await sendText(client, context, copy.help, options);
        return { ok: true, action: 'booking_unavailable' };
      }
      return requestHandoff(client, context, session, copy, 'Customer asked for a booking outside the booking workflow', message.id);
    }
    if (session.state === 'booking_selecting_service') {
      return handleBookingServiceSelection(client, context, session, { ...message, text }, options);
    }
    if (session.state === 'booking_selecting_date') {
      return handleBookingDate(client, context, session, { ...message, text }, options);
    }
    if (session.state === 'booking_selecting_slot') {
      return handleBookingSlot(client, context, session, { ...message, text }, options);
    }
    if (session.state === 'booking_reviewing') {
      return handleBookingReview(client, context, session, { ...message, text }, options);
    }
    return startBookingFlow(client, context, session, message, options);
  }

  const paymentState = ['awaiting_payment_method', 'payment_requested'].includes(session.state);
  if (paymentState && !policy.payments) {
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.help, options);
      return { ok: true, action: 'payment_unavailable' };
    }
    return requestHandoff(client, context, session, copy, 'Customer reached a payment step outside the checkout workflow', message.id);
  }

  const orderState = [
    'collecting_name',
    'collecting_delivery',
    'selecting_variant',
    'reviewing',
  ].includes(session.state);
  if (orderState && !policy.checkout) {
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.help, options);
      return { ok: true, action: 'checkout_unavailable' };
    }
    return requestHandoff(client, context, session, copy, 'Customer reached checkout outside the enabled workflow', message.id);
  }

  if (session.state === 'awaiting_payment_method') {
    return handlePaymentMethod(client, context, session, { ...message, text }, options);
  }
  if (session.state === 'payment_requested') {
    return handlePaymentRequested(client, context, session, { ...message, text }, options);
  }
  if (session.state === 'collecting_name') {
    return handleCollectingName(client, context, session, { ...message, text });
  }
  if (session.state === 'collecting_delivery') {
    return handleCollectingDelivery(client, context, session, { ...message, text });
  }
  if (session.state === 'selecting_variant') {
    return handleVariantSelection(client, context, session, { ...message, text }, options);
  }
  if (session.state === 'reviewing') {
    return handleReview(client, context, session, { ...message, text }, options);
  }
  if (session.state === 'handoff') {
    return { ok: true, action: 'skipped', reason: 'handoff_state' };
  }

  if (!policy.products) {
    if (context.settings?.handoff_enabled === false) {
      await sendText(client, context, copy.help, options);
      return { ok: true, action: 'service_help' };
    }
    return requestHandoff(client, context, session, copy, 'Customer asked outside the service workflow', message.id);
  }

  return handleBrowse(client, context, session, { ...message, text }, options);
}

function errorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error ?? 'WhatsApp commerce failed.');
}

export const whatsappCommerceTestHelpers = Object.freeze({
  detectLanguage,
  formatMoney,
  paymentMethodFromText,
  paymentOptionsText,
  buildSummary,
  answerProductQuestion,
  isHumanIntent,
  isBuyIntent,
  isConfirmIntent,
  isBookingIntent,
  parseQuantity,
  parseDelivery,
  parseAddress,
  parseBookingDate,
  parseBookingSlot,
  bookingServiceLines,
  copyFor,
  flowPolicy,
  BUSINESS_PERSONAS,
});

export function sendWhatsappCommerceText(client, context, text, options = {}) {
  return sendText(client, context, text, options);
}

export function sendWhatsappGraphPayload(context, payload, options = {}) {
  return postGraph(context, payload, options);
}

export function extractWhatsappCommerceMessages(payload) {
  return extractInboundMessages(payload);
}

export async function handleWhatsappCommerce(client, payload, options = {}) {
  const messages = extractInboundMessages(payload);
  if (!messages.length) {
    return { processed: 0, skipped: 0, failed: 0, results: [] };
  }

  const results = [];
  for (const message of messages) {
    try {
      results.push(await processInbound(client, message, options));
    } catch (error) {
      results.push({ ok: false, messageId: message.id, error: errorMessage(error) });
    }
  }

  return {
    processed: results.filter((result) => result.ok && !result.skipped).length,
    skipped: results.filter((result) => result.ok && result.skipped).length,
    failed: results.filter((result) => !result.ok).length,
    results,
  };
}
