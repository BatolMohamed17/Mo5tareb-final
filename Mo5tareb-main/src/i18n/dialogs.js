// Text for the pop-up windows: "Report listing" (Arabic + English).
// The people and listings in "sample" are fictional placeholders. Pages pass real info when they open a window.
// Words in {curly braces} are filled in by the code.
export const dialogsText = {
  ar: {
    dialogs: {
      dev: { label: "معاينة النوافذ", report: "نافذة الإبلاغ" },
      report: {
        title: "الإبلاغ عن الإعلان",
        sub: "أخبرنا بما يزعجك في هذا الإعلان. نراجع كل بلاغ.",
        sample: { title: "غرفة خاصة مشمسة في الدقي", meta: "سلمى حسن · الدقي، الجيزة" },
        reasonLabel: "سبب البلاغ",
        reasons: [
          { id: "misleading", label: "صور أو معلومات مضللة", hint: "الإعلان لا يطابق ما هو معروض فعلًا." },
          { id: "price", label: "سعر مختلف أو رسوم غير معلنة", hint: "رسوم إضافية أو مبلغ يختلف عن الإعلان." },
          { id: "unavailable", label: "مؤجّر بالفعل أو غير متاح", hint: "الإعلان ما زال ظاهرًا رغم عدم توفّره." },
          { id: "scam", label: "اشتباه في احتيال", hint: "إعلان مزيّف أو انتحال هوية أو طلب مريب." },
          { id: "unsafe", label: "محتوى غير آمن أو غير لائق", hint: "إساءة أو تمييز أو محتوى مخالف." },
          { id: "other", label: "سبب آخر", hint: "مشكلة أخرى غير مذكورة هنا." },
        ],
        detailsLabel: "أخبرنا بالمزيد",
        detailsPh: "ماذا حدث؟ ومتى لاحظت ذلك؟",
        hint: "لا تكتب بياناتك الشخصية هنا.",
        notice: "يراجع فريق الإشراف كل بلاغ. أبلغ فقط عن المشكلات الحقيقية.",
        submit: "إرسال البلاغ",
        cancel: "إلغاء",
        errors: { reason: "اختر سبب البلاغ.", short: "اكتب {min} حرفًا على الأقل." },
        alreadyReported: "لقد أبلغت عن هذا الإعلان من قبل.",
        done: { title: "وصلنا بلاغك", text: "شكرًا لمساعدتك في الحفاظ على أمان مغترب. سيراجعه فريقنا قريبًا.", button: "تم" },
      },
    },
  },

  en: {
    dialogs: {
      dev: { label: "Preview windows", report: "Report window" },
      report: {
        title: "Report listing",
        sub: "Tell us what’s wrong with this listing. We review every report.",
        sample: { title: "Sunny private room in Dokki", meta: "Salma Hassan · Dokki, Giza" },
        reasonLabel: "Reason for the report",
        reasons: [
          { id: "misleading", label: "Misleading photos or information", hint: "The listing doesn’t match what is really offered." },
          { id: "price", label: "Different price or unlisted fees", hint: "Extra fees or an amount that differs from the listing." },
          { id: "unavailable", label: "Already rented or unavailable", hint: "The listing is still showing although it isn’t available." },
          { id: "scam", label: "Suspected scam", hint: "A fake listing, impersonation or a suspicious request." },
          { id: "unsafe", label: "Unsafe or inappropriate content", hint: "Abuse, discrimination or other rule-breaking content." },
          { id: "other", label: "Something else", hint: "Another problem not listed here." },
        ],
        detailsLabel: "Tell us more",
        detailsPh: "What happened, and when did you notice it?",
        hint: "Please don’t include your personal details here.",
        notice: "Our moderation team reviews every report. Please only report real problems.",
        submit: "Submit report",
        cancel: "Cancel",
        errors: { reason: "Choose a reason for the report.", short: "Write at least {min} characters." },
        alreadyReported: "You have already reported this listing.",
        done: { title: "We got your report", text: "Thank you for helping keep Mo5tareb safe. Our team will review it soon.", button: "Done" },
      },
    },
  },
};
