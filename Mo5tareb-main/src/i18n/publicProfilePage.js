// Text for the Public profile page (Arabic + English).
// This is what OTHER people see: photo, badges, bio, lifestyle and (for landowners) listings.
// Documents, phone numbers and private addresses are never shown here.
export const publicProfileText = {
  ar: {
    publicProfile: {
      crumbs: { account: "حسابي", roommates: "زملاء السكن", current: "الملف العام" },
      preview: {
        text: "هكذا يظهر ملفك للآخرين. لا تظهر مستنداتك أو هاتفك أو عنوانك أبدًا.",
        back: "العودة إلى لوحة التحكم",
      },
      badges: { identity: "الهوية موثّقة", student: "القيد الجامعي موثّق", owner: "مالك موثّق" },
      actions: { connect: "تواصل", sent: "تم إرسال الطلب", edit: "تعديل الملف", back: "العودة إلى زملاء السكن", accept: "قبول", decline: "اعتذار", declined: "تم الاعتذار عن الطلب" },
      request: {
        incoming: "{name} أرسل لك طلب تعارف. إذا قبلت، سيظهر رقم هاتف كل منكما للآخر.",
        waiting: "تم إرسال طلبك. سيظهر الرقم عندما يقبل الطلب.",
        accepted: "تم قبول الطلب. يمكنكما الآن التواصل.",
        declined: "لم يتم قبول هذا الطلب.",
        phone: "رقم الهاتف",
        whatsapp: "فتح واتساب",
        error: "تعذّر حفظ ردك. حاول مرة أخرى.",
      },
      about: { title: "نبذة", lifestyle: "نمط الحياة" },
      facts: {
        title: "معلومات سريعة",
        university: "الجامعة",
        year: "السنة الدراسية",
        field: "التخصص",
        city: "المدينة",
        budget: "الميزانية",
        looking: "يبحث عن",
        since: "عضو منذ",
        group: { women: "سكن للبنات فقط", men: "سكن للشباب فقط" },
      },
      trust: {
        title: "ما الذي تم التحقق منه",
        identity: "تم فحص وثيقة الهوية",
        student: "تم فحص القيد الجامعي",
        owner: "تم فحص هوية المالك",
        privacy: "لا نعرض هنا المستندات أو رقم الهاتف أو العنوان. يبقى التواصل داخل مغترب حتى توافق.",
      },
      listings: { title: "إعلاناتي", sub: "السكن المتاح حاليًا لدى هذا المالك." },
    },
  },
  en: {
    publicProfile: {
      crumbs: { account: "My account", roommates: "Roommates", current: "Public profile" },
      preview: {
        text: "This is how others see your profile. Your documents, phone and address are never shown.",
        back: "Back to dashboard",
      },
      badges: { identity: "Identity verified", student: "Enrollment verified", owner: "Verified landlord" },
      actions: { connect: "Connect", sent: "Request sent", edit: "Edit profile", back: "Back to roommates", accept: "Accept", decline: "Decline", declined: "Request declined" },
      request: {
        incoming: "{name} sent you a roommate request. If you accept, you will both see each other’s phone number.",
        waiting: "Your request was sent. The phone number appears once they accept.",
        accepted: "Request accepted. You can now get in touch.",
        declined: "This request was not accepted.",
        phone: "Phone number",
        whatsapp: "Open WhatsApp",
        error: "Your answer could not be saved. Please try again.",
      },
      about: { title: "About", lifestyle: "Lifestyle" },
      facts: {
        title: "Quick facts",
        university: "University",
        year: "Year",
        field: "Field of study",
        city: "City",
        budget: "Budget",
        looking: "Looking for",
        since: "Member since",
        group: { women: "Women-only housing", men: "Men-only housing" },
      },
      trust: {
        title: "What was verified",
        identity: "Identity document checked",
        student: "University enrollment checked",
        owner: "Landlord identity checked",
        privacy: "We never show documents, phone numbers or addresses here. Contact stays inside Mo5tareb until you agree.",
      },
      listings: { title: "My listings", sub: "Housing this landlord currently offers." },
    },
  },
};
