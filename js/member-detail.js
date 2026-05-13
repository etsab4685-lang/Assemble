// js/member-detail.js

document.addEventListener('DOMContentLoaded', function() {
    const memberId = parseInt(getUrlParameter('id'));

    // البحث عن العضو في البيانات (نستخدم getData لضمان جلب التعديلات من LocalStorage)
    const allMembers = getData('membersList', typeof membersData !== 'undefined' ? membersData : []);
    const member = allMembers ? allMembers.find(m => m.id === memberId) : null;

    if (member) {
        // تحديث عنوان الصفحة
        document.getElementById('memberDetailPageTitle').innerText = `${member.name} - الجمعية الوطنية التشادية`;

        // تحديث ترويسة الصفحة
        document.getElementById('memberNameHeader').innerText = member.name;
        document.getElementById('memberPositionHeader').innerText = member.position;

        // تحديث تفاصيل العضو في البطاقة
        document.getElementById('memberImage').src = member.image;
        document.getElementById('memberImage').alt = `صورة ${member.name}`;
        document.getElementById('memberName').innerText = member.name;
        document.getElementById('memberPosition').innerText = member.position;
        document.getElementById('memberDistrict').innerText = `الدائرة الانتخابية: ${member.district}`;
        document.getElementById('memberBio').innerText = member.bio;

        // تحديث روابط التواصل الاجتماعي
        const socialLinksContainer = document.getElementById('memberSocialLinks');
        socialLinksContainer.innerHTML = ''; // مسح الروابط القديمة إن وجدت
        if (member.social) {
            if (member.social.twitter) {
                socialLinksContainer.innerHTML += `<a href="${member.social.twitter}" target="_blank"><i class="fab fa-twitter"></i></a>`;
            }
            if (member.social.facebook) {
                socialLinksContainer.innerHTML += `<a href="${member.social.facebook}" target="_blank"><i class="fab fa-facebook"></i></a>`;
            }
            if (member.social.email) {
                socialLinksContainer.innerHTML += `<a href="mailto:${member.social.email}"><i class="fas fa-envelope"></i></a>`;
            }
        }
    } else {
        // في حال عدم العثور على العضو
        document.getElementById('memberDetailPageTitle').innerText = "عضو غير موجود";
        document.getElementById('memberNameHeader').innerText = "عضو غير موجود";
        document.getElementById('memberPositionHeader').innerText = "الرجاء التأكد من الرابط.";
        // يمكنك إخفاء أو مسح محتوى البطاقة أو عرض رسالة خطأ
        document.querySelector('.member-info-card').innerHTML = '<div class="alert alert-danger text-center">عذراً، لم يتم العثور على تفاصيل هذا العضو.</div>';
    }
});