const { optionalLeadFields } = require('./leadRelations');
const FormDefinition = require('../model/schema/formDefinition');
const CustomField = require('../model/schema/customField');
const { categories, ages, bedrooms, floors } = require('./estateCatalog');
const { partnerCustomerStatuses } = require('./customerStatuses');
const { constructionStatuses, amenities } = require('./residenceCatalog');
const labels = {
  CASH: ['Cash', 'نقد', 'Peşin'], INSTALLMENTS: ['Installments', 'اقساط', 'Taksitli'], BOTH: ['Cash and installments', 'نقد و اقساط (هر دو)', 'Peşin ve taksitli'],
  Open: ['Open', 'باز', 'Açık'], Parking: ['Parking', 'توقف موقت', 'Bekletildi'], Waiting: ['Waiting', 'در انتظار', 'Beklemede'], Booked: ['Booked', 'رزروشده', 'Rezerve'], Sealed: ['Sealed', 'نهایی‌شده', 'Kesinleşti'],
  ...constructionStatuses, ...amenities,
  RESIDENTIAL: ['Residential', 'مسکونی', 'Konut'], COMMERCIAL: ['Commercial', 'تجاری', 'Ticari'],
  APARTMENT: ['Apartment', 'آپارتمان', 'Daire'], RESIDENCE: ['Residence', 'رزیدانس', 'Rezidans'], VILLA: ['Villa', 'ویلا', 'Villa'],
  SHOP: ['Shop', 'مغازه', 'Dükkan'], OFFICE: ['Office', 'دفتر', 'Ofis'], SALE: ['For Sale', 'فروش', 'Satılık'], RENT: ['For Rent', 'اجاره', 'Kiralık'],
  EMPTY: ['Empty', 'خالی', 'Boş'], TENANTED: ['Tenant Occupied', 'ملک با مستأجر', 'Kiracılı'], OWNER_OCCUPIED: ['Owner Occupied', 'مالک ساکن', 'Mülk Sahibi Kullanıyor'],
  NET: ['Net', 'خالص', 'Net'], GROSS: ['Gross', 'ناخالص', 'Brüt'], AVAILABLE: ['Available', 'موجود', 'Müsait'], SOLD: ['Sold', 'فروخته‌شده', 'Satıldı'],
  RENTED: ['Rented', 'اجاره‌شده', 'Kiralandı'],
  active: ['Active', 'فعال', 'Aktif'], pending: ['Pending', 'در انتظار', 'Beklemede'], contacted: ['Contacted', 'تماس گرفته‌شده', 'İletişime geçildi'], qualified: ['Qualified', 'واجد شرایط', 'Nitelikli'], viewing: ['Property Viewing', 'بازدید ملک', 'Gayrimenkul ziyareti'], negotiating: ['Negotiating', 'در حال مذاکره', 'Müzakere'], sold: ['Sold', 'خرید انجام‌شده', 'Satıldı'], rented: ['Rented', 'اجاره‌شده', 'Kiralandı'], lost: ['Lost', 'ناموفق', 'Kaybedildi'],
  LEAD: ['Lead', 'لید', 'Müşteri Adayı'], PARTNER_CUSTOMER: ['Partner Customer', 'مشتری همکار', 'İş Ortağı Müşterisi'],
  INDIVIDUAL: ['Individual', 'شخص حقیقی', 'Bireysel'], COMPANY: ['Company', 'شرکت', 'Şirket'], ACTIVE: ['Active', 'فعال', 'Aktif'], INACTIVE: ['Inactive', 'غیرفعال', 'Pasif'],
  AGE_0_1: ['0–1 year', '۰ تا ۱ سال', '0–1 yıl'], AGE_1_2: ['1–2 years', '۱ تا ۲ سال', '1–2 yıl'], AGE_2_5: ['2–5 years', '۲ تا ۵ سال', '2–5 yıl'],
  AGE_5_10: ['5–10 years', '۵ تا ۱۰ سال', '5–10 yıl'], AGE_10_20: ['10–20 years', '۱۰ تا ۲۰ سال', '10–20 yıl'], AGE_20_30: ['20–30 years', '۲۰ تا ۳۰ سال', '20–30 yıl'], AGE_30_PLUS: ['30+ years', 'بیش از ۳۰ سال', '30+ yıl'],
  TRY: ['Turkish Lira', 'لیر ترکیه', 'Türk Lirası'], USD: ['US Dollar', 'دلار آمریکا', 'ABD Doları'], EUR: ['Euro', 'یورو', 'Avro'],
  '0': ['Ground / 0', 'همکف / ۰', 'Zemin / 0'],
};
const localized = (en, fa, tr) => ({ en, fa, tr });
const options = values => values.map(value => ({ value, label: localized(...(labels[value] || labels[value.toLowerCase()] || [value, value, value])) }));
const field = (name, type, en, fa, tr, extra = {}) => ({ name, type, kind: 'SYSTEM_FIELD', enabled: true, required: false, label: localized(en, fa, tr), ...extra });
const required = { required: true };
const company = { condition: { customerType: 'COMPANY' } };
const address = () => [field('district', 'text', 'District', 'منطقه', 'İlçe'), field('neighborhood', 'text', 'Neighborhood', 'محله', 'Mahalle')];
const defaults = {
  Properties: [
    field('propertyAgent', 'select', 'Assigned Property Agent', 'کارشناس مسئول ملک', 'Atanan Gayrimenkul Danışmanı', { relation: 'Users' }),
    field('propertyOwner', 'select', 'Property Owner', 'مالک ملک', 'Mülk Sahibi', { relation: 'Contacts' }),
    field('title', 'text', 'Title', 'عنوان', 'Başlık', required), field('description', 'textarea', 'Description', 'توضیحات', 'Açıklama'),
    field('category', 'select', 'Property Category', 'دسته‌بندی ملک', 'Gayrimenkul Kategorisi', { ...required, options: options(Object.keys(categories)), defaultValue: 'RESIDENTIAL' }),
    field('subtype', 'select', 'Property Subtype', 'نوع ملک', 'Gayrimenkul Türü', { ...required, options: options(Object.values(categories).flat()) }),
    field('transactionType', 'radio', 'Transaction Type', 'نوع معامله', 'İşlem Türü', { ...required, options: options(['SALE', 'RENT']), defaultValue: 'SALE' }),
    field('suitableFor', 'multiselect', 'Suitable For', 'مناسب برای', 'Uygunluk', { options: [
      { value: 'LIVING', label: localized('Living', 'سکونت', 'Yaşam') },
      { value: 'INVESTMENT', label: localized('Investment', 'سرمایه‌گذاری', 'Yatırım') },
      { value: 'RESIDENCY', label: localized('Residency', 'اقامت', 'İkamet') },
      { value: 'CITIZENSHIP', label: localized('Citizenship', 'شهروندی', 'Vatandaşlık') },
    ] }),
    field('price.amount', 'currency', 'Price', 'قیمت', 'Fiyat', { ...required, min: 0 }),
    field('price.currency', 'select', 'Currency', 'ارز', 'Para Birimi', { ...required, options: options(['TRY', 'USD', 'EUR']), defaultValue: 'TRY' }),
    ...address(), field('isInsideResidence', 'checkbox', 'Is this property inside a Residence?', 'آیا ملک داخل یک رزیدانس قرار دارد؟', 'Gayrimenkul bir rezidans içerisinde mi?', { defaultValue: false }),
    field('residence', 'select', 'Residence', 'رزیدانس', 'Rezidans', { relation: 'Residences', condition: { isInsideResidence: true }, ...required }),
    field('bedroom', 'select', 'Bedroom Type', 'تعداد خواب', 'Oda Sayısı', { options: options(bedrooms), condition: { category: 'RESIDENTIAL' } }),
    field('buildingAge', 'select', 'Building Age', 'عمر ساختمان', 'Bina Yaşı', { options: options(ages) }),
    field('occupancyStatus', 'select', 'Occupancy Status', 'وضعیت سکونت', 'Kullanım Durumu', { options: options(['EMPTY', 'TENANTED', 'OWNER_OCCUPIED']) }),
    field('floor', 'select', 'Floor', 'طبقه', 'Kat', { options: options(floors) }),
    field('area.value', 'number', 'Area (m²)', 'متراژ (متر مربع)', 'Alan (m²)', { ...required, min: 0.01 }),
    field('area.type', 'select', 'Area Type', 'نوع متراژ', 'Alan Türü', { ...required, options: options(['NET', 'GROSS']), defaultValue: 'NET' }),
    field('sale.status', 'select', 'Transaction Status', 'وضعیت معامله', 'İşlem Durumu', { ...required, options: options(['AVAILABLE', 'SOLD', 'RENTED']), defaultValue: 'AVAILABLE' }),
    field('sale.buyerType', 'radio', 'Customer Type', 'نوع مشتری', 'Müşteri Türü', { ...required, options: options(['LEAD', 'PARTNER_CUSTOMER']), condition: { 'sale.status': ['SOLD', 'RENTED'] } }),
    field('sale.lead', 'select', 'Lead Customer', 'لید مشتری', 'Müşteri Adayı', { ...required, relation: 'Leads', condition: { 'sale.status': ['SOLD', 'RENTED'], 'sale.buyerType': 'LEAD' } }),
    field('sale.partnerCustomer', 'select', 'Partner Customer', 'مشتری همکار', 'İş Ortağı Müşterisi', { ...required, relation: 'Partner Customers', condition: { 'sale.status': ['SOLD', 'RENTED'], 'sale.buyerType': 'PARTNER_CUSTOMER' } }),
    field('sale.soldAt', 'date', 'Transaction Date', 'تاریخ معامله', 'İşlem Tarihi', { condition: { 'sale.status': ['SOLD', 'RENTED'] } }),
    field('files', 'file', 'Property Files', 'فایل‌های ملک', 'Gayrimenkul Dosyaları'),
  ],
  'Partner Customers': [
    field('customerType', 'radio', 'Customer Type', 'نوع مشتری', 'Müşteri Türü', { ...required, options: options(['INDIVIDUAL', 'COMPANY']), defaultValue: 'INDIVIDUAL' }),
    field('fullName', 'text', 'Full Name', 'نام کامل', 'Ad Soyad', { ...required, condition: { customerType: 'INDIVIDUAL' } }),
    field('companyName', 'text', 'Company Name', 'نام شرکت', 'Şirket Adı', { ...company, ...required }),
    field('contactPerson', 'text', 'Contact Person', 'شخص رابط', 'İlgili Kişi', company),
    field('phone', 'phone', 'Phone', 'تلفن', 'Telefon'), field('whatsapp', 'phone', 'WhatsApp', 'واتس‌اپ', 'WhatsApp'),
    field('email', 'email', 'Email', 'ایمیل', 'E-posta'), field('nationality', 'text', 'Nationality', 'ملیت', 'Uyruk'),
    field('address', 'textarea', 'Address', 'آدرس', 'Adres'), ...address(), field('taxNumber', 'text', 'Tax Number', 'شماره مالیاتی', 'Vergi Numarası', company),
    field('notes', 'textarea', 'Notes', 'یادداشت‌ها', 'Notlar'), field('status', 'select', 'Status', 'وضعیت', 'Durum', { ...required, options: options(partnerCustomerStatuses), defaultValue: 'ACTIVE' }),
  ],
  Residences: require('./residenceFormDefinition')({ field, options, required }),
};
Object.assign(defaults, require('./completeFormDefinitions')({ field, options, required }));
defaults.Properties.push(
  field('lrNo', 'text', 'L.R. Number', 'شماره ثبتی', 'L.R. Numarası'),
  field('Floor', 'number', 'Legacy Floor Number', 'شماره طبقه قدیمی', 'Eski Kat Numarası'),
  field('yearBuilt', 'number', 'Year Built', 'سال ساخت', 'Yapım Yılı'),
  field('propertyDescription', 'textarea', 'Property Description', 'توضیحات تکمیلی ملک', 'Gayrimenkul Açıklaması'),
  field('parking', 'radio', 'Parking', 'پارکینگ', 'Otopark', { options: options(['Yes', 'No']) }),
  field('flooringType', 'text', 'Flooring Type', 'نوع کف‌پوش', 'Zemin Türü'),
  field('location', 'text', 'Location', 'موقعیت', 'Konum'),
  field('Facility', 'text', 'Facilities', 'امکانات', 'Olanaklar'),
);
const legacyModules = [
  'Leads', 'Contacts', 'Tasks', 'Meetings', 'Calls', 'Emails', 'Opportunities',
  'Invoices', 'Quotes', 'Opportunity Project', 'Bank Details', 'Documents', 'Users',
  'Email Template',
];
const safeName = name => /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)*$/.test(name) && !name.split('.').some(part => ['__proto__', 'prototype', 'constructor', 'password', 'roles', 'createBy', 'deleted'].includes(part));
async function getDefinition(moduleName) {
  const [legacy, existing] = await Promise.all([
    CustomField.findOne({ moduleName, deleted: false }).lean(),
    FormDefinition.findOne({ moduleName }).lean(),
  ]);
  const mapLegacyFields = (kind = 'SYSTEM_FIELD') => (legacy?.fields || [])
    .filter(item => safeName(item.name)
      && !item.delete
      && !item.isDefault
      && (kind === 'SYSTEM_FIELD' || !item.fixed))
    .map(item => ({
      ...field(item.name,
        ({ check: 'checkbox', tel: 'phone', range: 'number', 'datetime-local': 'datetime' })[item.type]
          || (require('./estateCatalog').fieldTypes.includes(item.type) ? item.type : 'text'),
        item.label || item.name, item.label || item.name, item.label || item.name, {
          required: item.validation?.some(rule => rule.require) || false,
          locked: false,
          options: item.options?.map(option => ({
            value: String(option.value),
            label: localized(option.name, option.name, option.name),
          })),
          relation: item.ref,
        }),
      kind,
    }));
  if (existing) {
    const baseline = defaults[moduleName] || [];
    const mergedExisting = existing.fields.map(item => {
      const system = item.kind === 'SYSTEM_FIELD'
        ? baseline.find(candidate => candidate.name === item.name)
        : null;
      return system ? {
        ...item,
        ...(moduleName === 'Contacts' && item.name === 'state' ? {
          label: Object.fromEntries(Object.entries(item.label || system.label).map(([language, label]) => [
            language, ['State', 'state', 'مرحله'].includes(label) ? system.label[language] || system.label.en : label,
          ])),
        } : {}),
        // Repair generated invoice labels while retaining administrator-written labels.
        ...(moduleName === 'Invoices' && /^(billing|shipping)(Street|City|State|PostalCode|Country)$|^(subtotal|discount|tax|ptax|shipping|shippingTax|total|grandTotal)$/.test(item.name) ? {
          label: Object.fromEntries(Object.entries(item.label || system.label).map(([language, label]) => {
            const generated = /^(billing|shipping)/.test(item.name)
              ? item.name.replace(/^(billing|shipping)/, '$1 ').replace('PostalCode', 'Postal Code')
              : item.name.replace(/([a-z])([A-Z])/g, '$1 $2');
            return [language, label === generated || label === item.name ? system.label[language] || system.label.en : label];
          })),
        } : {}),
        storageType: system.type,
        // Repair legacy numeric layouts while respecting explicitly saved
        // select options, including options removed in Form Builder.
        ...(moduleName === 'Properties' && item.name === 'bedroom' && ['number', 'currency'].includes(item.type) ? {
          type: system.type, options: system.options,
        } : {}),
        relation: system.relation,
        condition: system.condition,
        external: Boolean(system.external),
        locked: false,
      } : { ...item, locked: false };
    });
    const existingNames = new Set(mergedExisting.map(item => item.name));
    const missing = baseline.filter(item => !existingNames.has(item.name) && !(existing.removedFields || []).includes(item.name));
    // A saved definition owns its custom fields. Re-importing legacy metadata
    // here resurrected fields that administrators deliberately removed.
    const additions = missing;
    return catalogFields(opportunityFields(optionalLeadFields({
      ...existing,
      fields: [...mergedExisting, ...additions.map((item, index) => ({
        ...item, locked: false, storageType: item.type,
        order: mergedExisting.length + index,
      }))],
    })));
  }
  if (!defaults[moduleName] && !legacyModules.includes(moduleName) && !legacy) return null;
  let fields;
  if (defaults[moduleName]) {
    const names = new Set(defaults[moduleName].map(item => item.name));
    fields = [
      ...defaults[moduleName],
      ...mapLegacyFields('CUSTOM_FIELD').filter(item => !names.has(item.name)),
    ];
  } else {
    fields = mapLegacyFields('SYSTEM_FIELD');
  }
  if (!fields.length && legacyModules.includes(moduleName)) {
    const modelName = { Users: 'User', Documents: 'Document', 'Email Template': 'EmailTemps' }[moduleName] || moduleName;
    const model = require('mongoose').models[modelName];
    fields = Object.entries(model?.schema.paths || {}).filter(([name, path]) => safeName(name) && !['createdDate', 'updatedDate', 'modifiedDate', '_id', '__v', 'customFields'].includes(name) && ['String', 'Number', 'Boolean', 'Date'].includes(path.instance)).map(([name, path]) => {
      const label = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
      return field(name, { String: 'text', Number: 'number', Boolean: 'checkbox', Date: 'datetime' }[path.instance], label, label, label, { required: Boolean(path.isRequired) });
    });
  }
  return catalogFields(opportunityFields(optionalLeadFields({ moduleName, revision: 0, fields: fields.map((f, order) => ({ ...f, locked: false, storageType: f.type, order })) })));
}
function opportunityFields(definition) {
  if (definition.moduleName !== 'Opportunities') return definition;
  const fields = definition.fields.map(item => item.name === 'probability' ? { ...item, readOnly: true }
    : item.name === 'salesStage' && item.kind === 'SYSTEM_FIELD' ? { ...item, allowUnlistedOptions: true } : item);
  return { ...definition, fields };
}
function catalogFields(definition) {
  // Reuse an administrator's existing suitability field and its stored codes.
  // This installation already has one, so avoid a second empty field.
  if (definition.moduleName === 'Properties' && definition.fields.some(field => field.kind === 'CUSTOM_FIELD' && require('./propertySuitability').isSuitabilityField(field))) {
    definition = { ...definition, fields: definition.fields.filter(field => field.name !== 'suitableFor') };
  }
  if (!['Properties', 'Residences', 'Partner Customers'].includes(definition.moduleName)) return definition;
  return { ...definition, fields: definition.fields.map(field => field.name === 'district' && field.kind === 'SYSTEM_FIELD'
    ? { ...field, type: 'text', storageType: 'text', catalog: 'districts', relation: undefined, options: undefined } : field) };
}
module.exports = { defaults, legacyModules, getDefinition, localized, safeName };
