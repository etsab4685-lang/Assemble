// js/admin.js

// التحقق من تسجيل الدخول (يتم تنفيذه فوراً)
// إذا كنا في صفحة admin.html ولم يتم تسجيل الدخول، نتوجه لصفحة login.html
if (window.location.pathname.includes('admin.html') && sessionStorage.getItem('isLoggedIn') !== 'true') {
    window.location.href = 'login.html';
}

// دالة لتهيئة قائمة المستخدمين
function initializeUsers() {
    let users = getData('siteUsers', []);
    let members = getData('membersList', typeof membersData !== 'undefined' ? membersData : []);

    // 1. التأكد من وجود الحسابات الأساسية
    const defaultUsers = [
        { username: 'admin', password: 'admin123', role: 'admin', position: 'مسؤول النظام' },
        { username: 'abdallahmht', password: 'Abdallahmht99', role: 'editor', position: 'محرر أخبار' },
        { username: 'user', password: 'user123', role: 'user', position: 'مواطن' },
        { username: 'ali abakar', password: 'aliAbakar6699', role: 'user', position: 'مواطن' }
    ];

    defaultUsers.forEach(defaultUser => {
        if (!users.find(u => u.username === defaultUser.username)) {
            users.push({
                ...defaultUser,
                profileImage: `https://i.pravatar.cc/150?u=${defaultUser.username}`,
                bio: 'حساب نظام أساسي.'
            });
        }
    });

    // 2. مزامنة الأعضاء تلقائياً (الأساس: كل عضو هو مستخدم)
    members.forEach(m => {
        if (!users.find(u => u.username === m.name)) {
            users.push({
                username: m.name, 
                password: String(m.id), 
                role: 'member', 
                profileImage: m.image,
                position: m.position,
                bio: m.bio
            });
        }
    });

    saveData('siteUsers', users);
}

// --- منطق التعرف على الوجه ---
async function initFaceAuth() {
    const video = document.getElementById('video');
    const statusMsg = document.getElementById('face-status-msg');
    const overlay = document.getElementById('face-loading-overlay');

    if (!video) return;

    overlay.classList.remove('d-none');
    startVideo();
    overlay.classList.add('d-none');
    detectFace(); // المعالجة الآن تتم عبر الخادم لزيادة الدقة والأمان
}

function startVideo() {
    const video = document.getElementById('video');
    navigator.mediaDevices.getUserMedia({ video: {} })
        .then(stream => {
            video.srcObject = stream;
        })
        .catch(err => {
            document.getElementById('face-status-msg').innerText = "الكاميرا غير متاحة.";
        });
}

async function detectFace() {
    const video = document.getElementById('video');
    const statusMsg = document.getElementById('face-status-msg');

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    const recognitionInterval = setInterval(async () => {
        if (video.paused || video.ended) return;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = canvas.toDataURL('image/jpeg');

        try {
            const response = await fetch('http://localhost:5000/verify_face', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: imageData, username: 'any' })
            });
            const result = await response.json();

            if (result.status === 'success') {
                clearInterval(recognitionInterval);
                const identifiedUser = result.users[0];
                const users = getData('siteUsers', []);
                let foundUser = users.find(u => u.username === identifiedUser.name);
                
                if (!foundUser) {
                    // إنشاء مستخدم مؤقت إذا تم التعرف عليه في DB ولم يكن في LocalStorage
                    foundUser = { 
                        username: identifiedUser.name, 
                        role: identifiedUser.role === 'master' ? 'admin' : 'user', 
                        profileImage: 'img/assm.jpeg' 
                    };
                }
                loginSuccess(foundUser);
            } else if (result.status === 'pending') {
                statusMsg.innerText = "وجه غير مسجل. تم إرسال طلب للمسؤول.";
                statusMsg.className = "text-warning fw-bold";
            }
        } catch (err) {
            console.error("خطأ في الاتصال بخادم التعرف:", err);
        }
    }, 2500);
}

function loginSuccess(foundUser) {
    sessionStorage.setItem('isLoggedIn', 'true');
    sessionStorage.setItem('username', foundUser.username);
    sessionStorage.setItem('userRole', foundUser.role);
    sessionStorage.setItem('userImage', foundUser.profileImage);
    
    // إيقاف الكاميرا قبل الانتقال
    const video = document.getElementById('video');
    if (video && video.srcObject) {
        video.srcObject.getTracks().forEach(track => track.stop());
    }
    
    window.location.href = 'admin.html';
}

// --- دالة التحقق من الوجه قبل التصويت (منع التزوير) ---
async function verifyVoterFace(onSuccess) {
    const video = document.getElementById('votingVideo');
    const statusMsg = document.getElementById('voting-face-status');
    const currentUsername = sessionStorage.getItem('username');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    if (!video) return;

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: {} });
        video.srcObject = stream;
        statusMsg.innerText = "جاري التحقق من الهوية عبر خادم الأمان...";
        statusMsg.className = "alert alert-info py-2";
    } catch (err) {
        statusMsg.innerText = "الكاميرا غير متاحة. يرجى السماح بالوصول للكاميرا.";
        statusMsg.className = "alert alert-danger py-2";
        return;
    }

    const verificationInterval = setInterval(async () => {
        if (!video.srcObject) { clearInterval(verificationInterval); return; }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = canvas.toDataURL('image/jpeg');

        try {
            const response = await fetch('http://localhost:5000/verify_face', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: imageData, username: currentUsername })
            });
            const result = await response.json();

            if (result.status === 'success' && result.users.some(u => u.name === currentUsername)) {
                clearInterval(verificationInterval);
                statusMsg.innerText = "تم تأكيد الهوية بنجاح!";
                statusMsg.className = "alert alert-success py-2 fw-bold";
                
                if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
                video.srcObject = null;
                
                onSuccess();
            } else {
                statusMsg.innerText = "فشل التحقق: الوجه لا يطابق صاحب الحساب!";
                statusMsg.className = "alert alert-danger py-2 small";
            }
        } catch (err) {
            console.error("خطأ في التحقق:", err);
        }
    }, 2000);

    // إيقاف الكاميرا عند إغلاق النافذة يدوياً
    const modalEl = document.getElementById('voterFaceAuthModal');
    if (modalEl) {
        modalEl.addEventListener('hidden.bs.modal', () => {
            clearInterval(verificationInterval);
            if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
            video.srcObject = null;
        }, { once: true });
    }
}
// --- نهاية منطق الوجه ---

let currentSort = {
    column: 'id',
    direction: 'asc'
};

let currentMessageFilter = 'all';

document.addEventListener('DOMContentLoaded', function() {
    initializeUsers();

    // معالجة نموذج تسجيل الدخول (إذا كنا في صفحة login.html)
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const loginCard = document.getElementById('loginCard');
    const registerCard = document.getElementById('registerCard');
    const switchToRegister = document.getElementById('switchToRegister');
    const switchToLogin = document.getElementById('switchToLogin');
    const faceAuthCard = document.getElementById('faceAuthCard');
    const switchToManual = document.getElementById('switchToManual');

    // بدء نظام الوجه عند تحميل الصفحة
    if (faceAuthCard) {
        initFaceAuth();
    }

    if (switchToManual) {
        switchToManual.addEventListener('click', () => {
            faceAuthCard.classList.add('d-none');
            loginCard.classList.remove('d-none');
        });
    }

    if (loginCard && registerCard) { // التأكد من أننا في صفحة الدخول/التسجيل
        switchToRegister.addEventListener('click', (e) => {
            e.preventDefault();
            loginCard.classList.add('d-none');
            registerCard.classList.remove('d-none');
        });

        switchToLogin.addEventListener('click', (e) => {
            e.preventDefault();
            registerCard.classList.add('d-none');
            loginCard.classList.remove('d-none');
        });

        loginForm.addEventListener('submit', function(e) {
            e.preventDefault();
            const user = document.getElementById('username').value;
            const pass = document.getElementById('password').value;
            const errorMsg = document.getElementById('errorMessage');

            const users = getData('siteUsers', []);
            const foundUser = users.find(u => u.username === user && u.password === pass);

            if (foundUser) {
                sessionStorage.setItem('isLoggedIn', 'true');
                sessionStorage.setItem('username', foundUser.username);
                sessionStorage.setItem('userRole', foundUser.role);
                sessionStorage.setItem('userImage', foundUser.profileImage);
                window.location.href = 'admin.html';
            } else {
                errorMsg.classList.remove('d-none');
            }
        });

        registerForm.addEventListener('submit', function(e) {
            e.preventDefault();
            const username = document.getElementById('registerUsername').value;
            const pass = document.getElementById('registerPassword').value;
            const confirmPass = document.getElementById('registerConfirmPassword').value;
            const errorMsg = document.getElementById('registerErrorMessage');
            const successMsg = document.getElementById('registerSuccessMessage');

            errorMsg.classList.add('d-none');
            successMsg.classList.add('d-none');

            if (pass !== confirmPass) {
                errorMsg.innerText = 'كلمتا المرور غير متطابقتين.';
                errorMsg.classList.remove('d-none');
                return;
            }

            let users = getData('siteUsers', []);
            if (users.find(u => u.username === username)) {
                errorMsg.innerText = 'اسم المستخدم هذا موجود بالفعل.';
                errorMsg.classList.remove('d-none');
                return;
            }

            users.push({ 
                username, 
                password: pass, 
                role: 'user', 
                profileImage: `https://i.pravatar.cc/150?u=${username}`,
                position: 'عضو جديد',
                bio: '' 
            }); // New users are editors by default
            saveData('siteUsers', users);

            successMsg.innerText = 'تم التسجيل بنجاح! يمكنك الآن تسجيل الدخول.';
            successMsg.classList.remove('d-none');
            registerForm.reset();
        });

        return; // لا نكمل تنفيذ بقية الكود في صفحة الدخول
    }

    // تحميل بيانات لوحة التحكم
    loadMembers();
    loadNews(); // استدعاء تحميل الأخبار أيضاً
    loadCommittees(); // استدعاء تحميل اللجان
    loadVotes(); // تحميل جلسات التصويت
    loadMessages(currentMessageFilter); // استدعاء تحميل الرسائل    

    // التحكم في الواجهة بناءً على صلاحيات المستخدم
    // جلب بيانات المستخدم الحالي لعرضها
    const userRole = sessionStorage.getItem('userRole');
    const username = sessionStorage.getItem('username');
    const userImage = sessionStorage.getItem('userImage') || 'https://i.pravatar.cc/150'; // صورة افتراضية في حال عدم وجودها

    const userDisplayElement = document.getElementById('user-display-name'); // This is now the <a> tag
    if (userDisplayElement) {
        userDisplayElement.innerHTML = `
            <img src="${userImage}" alt="صورة المستخدم" class="rounded-circle me-2" style="width: 32px; height: 32px; object-fit: cover;">
            <span class="fw-bold text-primary">${username || 'مستخدم'}</span>
        `;
    }

    if (userRole === 'editor') {
        // إخفاء الأقسام والأزرار الخاصة بالمدير فقط
        // إخفاء الروابط في القائمة الجانبية
        if (document.getElementById('sidebar-logs')) document.getElementById('sidebar-logs').style.display = 'none';
        if (document.getElementById('sidebar-members')) document.getElementById('sidebar-members').style.display = 'none';
        if (document.getElementById('sidebar-messages')) document.getElementById('sidebar-messages').style.display = 'none';
        if (document.getElementById('sidebar-committees')) document.getElementById('sidebar-committees').style.display = 'none';
        
        // إخفاء بطاقات الإحصائيات
        if (document.getElementById('stats-members')) document.getElementById('stats-members').style.display = 'none';
        if (document.getElementById('stats-messages')) document.getElementById('stats-messages').style.display = 'none';
        if (document.getElementById('stats-committees')) document.getElementById('stats-committees').style.display = 'none';

        // إخفاء الأقسام الرئيسية
        if (document.getElementById('members-section')) document.getElementById('members-section').style.display = 'none';
        if (document.getElementById('messages-section')) document.getElementById('messages-section').style.display = 'none';
        if (document.getElementById('committees-section')) document.getElementById('committees-section').style.display = 'none';

        // إخفاء رابط إعدادات الموقع
        const settingsLink = document.getElementById('admin-settings-link');
        if (settingsLink) settingsLink.style.display = 'none';
    }

    if (userRole === 'user') {
        // إخفاء كل ماله علاقة بالإدارة
        const adminElements = [
            'sidebar-members', 'sidebar-news', 'sidebar-committees', 'sidebar-messages',
            'stats-members', 'stats-news', 'stats-committees', 'stats-messages',
            'members-section', 'news-section', 'committees-section', 'messages-section',
            'sidebar-logs', 'logs-section',
            'admin-settings-link'
        ];
        adminElements.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });

        // إظهار قسم المستخدم
        const userSection = document.getElementById('user-requests-section');
        const userSidebarLink = document.getElementById('sidebar-user-requests');
        if (userSection) userSection.classList.remove('d-none');
        if (userSidebarLink) userSidebarLink.classList.remove('d-none');

        // تعبئة بيانات المستخدم في النموذج تلقائياً
        const uNameInput = document.getElementById('userContactName');
        const uEmailInput = document.getElementById('userContactEmail');
        if (uNameInput) uNameInput.value = username;
        // يمكن إضافة البريد الإلكتروني إذا كان مخزناً في بيانات المستخدم
    }

    // إعدادات خاصة بالمسؤول (Admin)
    if (userRole === 'admin') {
        const logsSection = document.getElementById('logs-section');
        const logsSidebarLink = document.getElementById('sidebar-logs');
        if (logsSection) logsSection.classList.remove('d-none');
        if (logsSidebarLink) logsSidebarLink.classList.remove('d-none');
        loadAdminLogs();
    }

    // تفعيل البحث في قائمة الأعضاء
    const memberSearchInput = document.getElementById('memberSearchInput');
    if (memberSearchInput) {
        memberSearchInput.addEventListener('input', (e) => loadMembers(e.target.value));
    }

    // تفعيل الفرز في جدول الأعضاء
    document.querySelectorAll('#members-section .sortable').forEach(header => {
        header.addEventListener('click', () => {
            const column = header.dataset.sort;
            const direction = (currentSort.column === column && currentSort.direction === 'asc') ? 'desc' : 'asc';
            
            currentSort.column = column;
            currentSort.direction = direction;

            loadMembers(document.getElementById('memberSearchInput').value);
        });
    });

});

// --- وظيفة جلب وعرض سجلات المسؤول ---
async function loadAdminLogs() {
    const container = document.getElementById('admin-logs-container');
    if (!container || sessionStorage.getItem('userRole') !== 'admin') return;

    // جلب السجلات من التخزين المحلي مباشرة (بدون بايثون حالياً)
    const logs = getData('adminLogs', []);
    
    if (logs.length > 0) {
        container.innerHTML = logs.map(log => `
            <li class="list-group-item py-1 bg-transparent border-bottom">
                <span class="text-muted fw-bold" style="font-size: 0.8rem;">[${log.time}]</span>
                <span class="ms-2"><strong>${log.action}:</strong> ${log.details}</span>
            </li>
        `).join('');
    } else {
        container.innerHTML = `<li class="list-group-item text-muted">لا توجد سجلات حالياً.</li>`;
    }
}

// دالة مساعدة لحفظ السجلات محلياً
function saveLocalLog(action, details) {
    const logs = getData('adminLogs', []);
    logs.unshift({
        time: new Date().toLocaleString('ar-EG'),
        action: action,
        details: details
    });
    saveData('adminLogs', logs.slice(0, 100)); // الاحتفاظ بآخر 100 سجل فقط
}

window.downloadLogFile = function() {
    // فتح رابط التحميل المباشر من خادم بايثون في نافذة جديدة لبدء التنزيل
    window.location.href = 'http://localhost:5000/download_admin_logs';
};

// طلب الإذن بإرسال إشعارات المتصفح عند تحميل الصفحة للمسؤول
if (window.Notification && Notification.permission !== "granted") {
    Notification.requestPermission();
}

let lastPendingCount = 0;

// --- إدارة طلبات الوجه المعلقة (للمسؤول) ---
async function loadPendingFaceRequests() {
    const container = document.getElementById('pending-faces-container');
    const section = document.getElementById('face-requests-section');
    if (!container || sessionStorage.getItem('userRole') !== 'admin') return;

    try {
        const response = await fetch('http://localhost:5000/get_pending_requests');
        const requests = await response.json();

    if (requests.length > lastPendingCount) {
        sendBrowserNotification("طلب دخول جديد", "هناك وجه جديد ينتظر الموافقة");
        // اختياري: تشغيل صوت تنبيه إذا وجد عنصر audio
        const sound = new Audio('assets/notification.mp3');
        if (sound) sound.play().catch(() => {});
    }
    lastPendingCount = requests.length;

    if (requests.length > 0) {
        section.classList.remove('d-none');
        container.innerHTML = requests.map(req => `
            <div class="col-md-3">
                <div class="card h-100 text-center shadow-sm">
                    <img src="${req.image}" class="card-img-top" style="height:150px; object-fit:cover;">
                    <div class="card-body">
                        <input type="text" id="user_${req.id}" class="form-control form-control-sm mb-2" placeholder="اسم المستخدم">
                        <button class="btn btn-success btn-sm w-100 mb-1" onclick="approveFace('${req.id}')">موافقة</button>
                        <button class="btn btn-danger btn-sm w-100" onclick="rejectFace('${req.id}')">رفض</button>
                    </div>
                </div>
            </div>
        `).join('');
    } else {
        section.classList.add('d-none');
    }
    } catch (error) {
        console.error("خطأ في جلب طلبات الوجه:", error);
    }
}

window.approveFace = async (reqId) => {
    const username = document.getElementById(`user_${reqId}`).value;
    if (!username) return alert("يرجى إدخال اسم للمستخدم");

    try {
        const response = await fetch('http://localhost:5000/approve_request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ request_id: reqId, username: username })
        });
        const result = await response.json();
        if (result.status === 'success') {
            alert(`تم تفعيل حساب ${username} بنجاح!`);
            loadPendingFaceRequests();
            loadAdminLogs(); // لتحديث السجل في الواجهة
        } else {
            alert("خطأ: " + result.message);
        }
    } catch (error) {
        alert("فشل الاتصال بالخادم");
    }
};

window.rejectFace = async (reqId) => {
    try {
        await fetch('http://localhost:5000/reject_request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ request_id: reqId })
        });
        loadPendingFaceRequests();
        loadAdminLogs();
    } catch (error) {
        console.error("خطأ في رفض الطلب");
    }
};

window.rejectAllFaces = async () => {
    if (!confirm("هل أنت متأكد من رفض وحذف جميع الطلبات المعلقة؟")) return;
    try {
        await fetch('http://localhost:5000/reject_all_requests', { method: 'POST' });
        loadPendingFaceRequests();
        loadAdminLogs();
    } catch (error) {
        console.error("خطأ في حذف الكل");
    }
};

// دالة مساعدة لإرسال إشعارات المتصفح
function sendBrowserNotification(title, message) {
    if (window.Notification && Notification.permission === "granted") {
        new Notification(title, {
            body: message,
            icon: "img/assm.jpeg"
        });
    }
}

// تشغيل الفحص الدوري للطلبات المعلقة للمسؤول
if (sessionStorage.getItem('userRole') === 'admin') setInterval(loadPendingFaceRequests, 5000);

function updateSortIcons() {
    document.querySelectorAll('#members-section .sortable').forEach(header => {
        const icon = header.querySelector('i');
        if (!icon) return;

        const column = header.dataset.sort;
        
        if (column === currentSort.column) {
            icon.className = currentSort.direction === 'asc' ? 'fas fa-sort-up' : 'fas fa-sort-down';
        } else {
            icon.className = 'fas fa-sort';
        }
    });
}

// تحميل الأعضاء (من LocalStorage أو من الملف الأصلي)
function loadMembers(searchTerm = '') {
    let members = getData('membersList', typeof membersData !== 'undefined' ? membersData : []);
    let users = getData('siteUsers', []);

    const tableBody = document.getElementById('membersTableBody');
    const countElement = document.getElementById('total-members-count');
    const addMemberButton = document.getElementById('add-member-button');
    
    if (members) {
        countElement.innerText = members.length;
        const userRole = sessionStorage.getItem('userRole');

        // التحكم في زر إضافة عضو بناءً على العدد الإجمالي
        if (addMemberButton && userRole === 'admin') {
            if (members.length >= 187) {
                addMemberButton.disabled = true;
                addMemberButton.setAttribute('title', 'لا يمكن إضافة المزيد، تم الوصول للحد الأقصى (187).');
            } else {
                addMemberButton.disabled = false;
                addMemberButton.setAttribute('title', 'إضافة عضو جديد');
            }
        }
        
        // تصفية الأعضاء بناءً على البحث
        let filteredMembers = searchTerm 
            ? members.filter(m => m.name.toLowerCase().includes(searchTerm.toLowerCase())) 
            : [...members];

        // فرز الأعضاء
        filteredMembers.sort((a, b) => {
            const col = currentSort.column;
            const dir = currentSort.direction === 'asc' ? 1 : -1;

            if (col === 'id') {
                return (a.id - b.id) * dir;
            }

            const valA = a[col] ? String(a[col]).toLowerCase() : '';
            const valB = b[col] ? String(b[col]).toLowerCase() : '';
            
            return valA.localeCompare(valB, 'ar') * dir;
        });

        // تحديث أيقونات الفرز
        updateSortIcons();
        tableBody.innerHTML = '';
        filteredMembers.forEach(member => {
            let actionsHtml = '';
            if (userRole === 'admin') {
                actionsHtml = `
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editMember(${member.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteMember(${member.id})"><i class="fas fa-trash-alt"></i></button>
                `;
            }
            
            // عرض أيقونة بجانب الاسم إذا كان للموظف بصمة وجه مسجلة
            const user = users.find(u => u.username === member.name);
            const faceBadge = (user && user.faceDescriptor) ? '<i class="fas fa-user-check text-success ms-1" title="بصمة الوجه مفعلة"></i>' : '';

            const row = `
                <tr>
                    <th scope="row">${member.id}</th>
                    <td>${member.name} ${faceBadge}</td>
                    <td>${member.position}</td>
                    <td>${member.district || 'غير محدد'}</td>
                    <td>${actionsHtml}</td>
                </tr>
            `;
            tableBody.innerHTML += row;
        });
    }
}

// حذف عضو
window.deleteMember = function(id) {
    if (sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }
    if(confirm('هل أنت متأكد من حذف هذا العضو؟')) {
        let members = getData('membersList', []);
        const memberToDelete = members.find(m => m.id === id);
        members = members.filter(m => m.id !== id);
        saveData('membersList', members);
        
        // حذف المستخدم من نظام الدخول أيضاً
        let users = getData('siteUsers', []);
        users = users.filter(u => u.username !== memberToDelete.name);
        saveData('siteUsers', users);

        loadMembers();
    }
};

// فتح النافذة للتعديل
window.editMember = function(id) {
    let members = getData('membersList', []);
    const member = members.find(m => m.id === id);
    
    if(member) {
        document.getElementById('memberId').value = member.id;
        document.getElementById('memberName').value = member.name;
        document.getElementById('memberPosition').value = member.position;
        document.getElementById('memberDistrict').value = member.district;
        document.getElementById('memberImage').value = member.image;
        document.getElementById('memberBio').value = member.bio;
        
        // فتح المودال
        var myModal = new bootstrap.Modal(document.getElementById('addMemberModal'));
        myModal.show();
    }
};

// حفظ العضو (إضافة جديد أو تحديث)
window.saveMember = function() {
    const id = document.getElementById('memberId').value;
    const name = document.getElementById('memberName').value;
    const position = document.getElementById('memberPosition').value;
    const district = document.getElementById('memberDistrict').value;
    const image = document.getElementById('memberImage').value || 'https://source.unsplash.com/300x300/?person';
    const bio = document.getElementById('memberBio').value;

    // Only admins can add new members
    if (!id && sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية لإضافة أعضاء جدد.');
        return;
    }

    let members = getData('membersList', []);

    if (id) {
        // تحديث عضو موجود
        const index = members.findIndex(m => m.id == id);
        if (index !== -1) {
            members[index] = { ...members[index], name, position, district, image, bio };
        }
    } else {
        // إضافة عضو جديد
        if (members.length >= 187) {
            alert('لا يمكن إضافة عضو جديد. لقد تم الوصول إلى الحد الأقصى لعدد أعضاء البرلمان (187).');
            const modalInstance = bootstrap.Modal.getInstance(document.getElementById('addMemberModal'));
            if (modalInstance) {
                modalInstance.hide();
            }
            return;
        }
        const newId = members.length > 0 ? Math.max(...members.map(m => m.id)) + 1 : 1;
        members.push({
            id: newId,
            name,
            position,
            district,
            image,
            bio,
            social: {}
        });

        // إضافة العضو كمستخدم للنظام للسماح له بالدخول
        let users = getData('siteUsers', []);
        users.push({
            username: name, // اسم المستخدم هو اسم العضو
            password: String(newId), // كلمة المرور هي رقم هوية العضو الجديد
            role: 'member',
            profileImage: image,
            position: position,
            bio: bio
        });
        saveData('siteUsers', users);
    }

    saveData('membersList', members);
    location.reload(); // إعادة تحميل الصفحة لتحديث الجدول وإغلاق المودال
};

// دالة تصدير الأعضاء إلى ملف CSV
window.exportMembersToCSV = function() {
    if (sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }

    const members = getData('membersList', []);
    if (members.length === 0) {
        alert('لا يوجد أعضاء لتصديرهم.');
        return;
    }

    const headers = ['ID', 'الاسم', 'المنصب', 'الدائرة', 'رابط الصورة', 'نبذة'];
    const csvHeader = headers.join(',') + '\n';

    const csvRows = members.map(member => {
        return [
            member.id,
            formatCSVField(member.name),
            formatCSVField(member.position),
            formatCSVField(member.district),
            formatCSVField(member.image),
            formatCSVField(member.bio)
        ].join(',');
    }).join('\n');

    downloadCSV(csvHeader + csvRows, "parliament_members.csv");
};

// دالة مساعدة لقص الصورة وتوسيط الوجه آلياً قبل الرفع
async function cropFaceImage(img, box) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    // إضافة هامش بنسبة 35% حول الوجه (للحصول على صورة تشبه صورة الهوية)
    const padding = 0.35;
    let x = box.x - (box.width * padding);
    let y = box.y - (box.height * padding);
    let w = box.width * (1 + padding * 2);
    let h = box.height * (1 + padding * 2);

    // التأكد من أن الإحداثيات داخل حدود الصورة الأصلية
    x = Math.max(0, x);
    y = Math.max(0, y);
    w = Math.min(img.width - x, w);
    h = Math.min(img.height - y, h);

    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.9);
}

// دالة للتأكد من تحميل نماذج face-api للتحقق المحلي
async function ensureFaceApiModels() {
    if (typeof faceapi === 'undefined') return;
    if (!faceapi.nets.ssdMobilenetv1.params) {
        await faceapi.nets.ssdMobilenetv1.loadFromUri('models');
        await faceapi.nets.faceLandmark68Net.loadFromUri('models');
        await faceapi.nets.faceRecognitionNet.loadFromUri('models');
    }
}

// دالة لرفع صورة الوجه يدوياً للموظف وإرسالها لخادم بايثون
window.uploadFaceManual = async function() {
    const username = document.getElementById('memberName').value;
    const fileInput = document.getElementById('manualFaceUpload');

    let croppedImageData = null;

    if (!username) {
        return alert("يرجى إدخال اسم العضو أولاً لربط البصمة به.");
    }

    if (!fileInput.files || fileInput.files.length === 0) {
        return alert("يرجى اختيار ملف صورة أولاً.");
    }

    const file = fileInput.files[0];

    // --- فحص جودة الصورة وعدد الوجوه محلياً قبل الإرسال ---
    try {
        await ensureFaceApiModels();
        const img = await faceapi.bufferToImage(file);
        const detections = await faceapi.detectAllFaces(img);

        if (detections.length === 0) {
            alert("خطأ: لم يتم اكتشاف أي وجه في الصورة المرفوعة. يرجى اختيار صورة واضحة ومضاءة جيداً للموظف.");
            return;
        }
        if (detections.length > 1) {
            alert(`تنبيه: تم اكتشاف ${detections.length} وجوه. يرجى رفع صورة تحتوي على وجه الموظف المقصود فقط لتجنب الأخطاء.`);
            return;
        }
        
        // فحص جودة: هل الوجه واضح وقريب كفاية؟
        const face = detections[0].box;
        const faceCoverage = (face.width * face.height) / (img.width * img.height);
        if (faceCoverage < 0.015) { // إذا كان الوجه يشغل أقل من 1.5% من مساحة الصورة
            alert("تنبيه: الوجه بعيد جداً أو غير واضح. يرجى استخدام صورة أقرب لوجه الموظف لضمان دقة التعرف.");
            return;
        }
        
        // تنفيذ عملية القص التلقائي وتوسيط الوجه
        croppedImageData = await cropFaceImage(img, detections[0].box);
    } catch (err) {
        console.warn("فشل التحقق المحلي من الوجه، سيتم الاعتماد على فحص الخادم:", err);
    }

    const reader = new FileReader();

    reader.onload = async function(e) {
        const imageData = croppedImageData || e.target.result; // إرسال الصورة المقصوصة إن وجدت، وإلا الأصلية
        try {
            const response = await fetch('http://localhost:5000/register_face', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: username, image: imageData })
            });
            const result = await response.json();
            if (result.status === 'success') {
                alert("تم استخراج البصمة وتشفيرها وحفظها في قاعدة البيانات بنجاح!");
                // تحديث واجهة الجدول لإظهار أيقونة "البصمة مفعلة"
                let users = getData('siteUsers', []);
                let uIdx = users.findIndex(u => u.username === username);
                if (uIdx !== -1) { users[uIdx].faceDescriptor = true; saveData('siteUsers', users); }
                loadMembers(document.getElementById('memberSearchInput').value);
                fileInput.value = ''; 
            } else {
                alert("خطأ: " + result.message);
            }
        } catch (error) {
            alert("فشل الاتصال بخادم التشفير. تأكد من تشغيل ملف face_auth_service.py");
        }
    };
    reader.readAsDataURL(file);
};

// دالة تسجيل الخروج
window.logout = function() {
    sessionStorage.removeItem('isLoggedIn');
    window.location.href = 'login.html';
};

// --- وظائف إدارة الأخبار ---

// تحميل الأخبار (من LocalStorage أو من الملف الأصلي)
function loadNews() {
    let news = getData('newsList', typeof newsData !== 'undefined' ? newsData : []);

    const tableBody = document.getElementById('newsTableBody');
    const countElement = document.getElementById('total-news-count');
    
    tableBody.innerHTML = '';
    
    if (news) {
        countElement.innerText = news.length;
        const userRole = sessionStorage.getItem('userRole');
        const currentUsername = sessionStorage.getItem('username');
        
        news.forEach((item, index) => {
            let actionsHtml = '<span>لا توجد إجراءات</span>'; // الوضع الافتراضي للمستخدم العادي
            
            // يمكن للمسؤول تعديل أي خبر، ويمكن للمحرر تعديل أخباره فقط
            const canModify = userRole === 'admin' || (userRole === 'editor' && item.author === currentUsername);

            if (canModify) {
                actionsHtml = `<button class="btn btn-sm btn-outline-primary me-1" onclick="editNews(${item.id})"><i class="fas fa-edit"></i></button>
                               <button class="btn btn-sm btn-outline-danger" onclick="deleteNews(${item.id})"><i class="fas fa-trash-alt"></i></button>`;
            }

            const row = `
                <tr>
                    <th scope="row">${item.id}</th>
                    <td>${item.title}</td>
                    <td>${item.author || 'غير معروف'}</td>
                    <td>${item.date}</td>
                    <td>
                        ${actionsHtml}
                    </td>
                </tr>
            `;
            tableBody.innerHTML += row;
        });
    }
}

// حذف خبر
window.deleteNews = function(id) {
    const userRole = sessionStorage.getItem('userRole');
    const currentUsername = sessionStorage.getItem('username');
    let news = getData('newsList', []);
    const newsItem = news.find(item => item.id === id);

    if (!newsItem) return;

    const canDelete = userRole === 'admin' || (userRole === 'editor' && newsItem.author === currentUsername);

    if (!canDelete) {
        alert('ليس لديك الصلاحية لحذف هذا الخبر.');
        return;
    }

    if(confirm('هل أنت متأكد من حذف هذا الخبر؟')) {
        news = news.filter(item => item.id !== id); // Re-assign to the filtered array
        saveData('newsList', news);
        loadNews();
    }
};

// فتح النافذة للتعديل
window.editNews = function(id) {
    let news = getData('newsList', []);
    const item = news.find(n => n.id === id);

    if (!item) return;

    const userRole = sessionStorage.getItem('userRole');
    const currentUsername = sessionStorage.getItem('username');
    const canEdit = userRole === 'admin' || (userRole === 'editor' && item.author === currentUsername);

    if (!canEdit) {
        alert('ليس لديك الصلاحية لتعديل هذا الخبر.');
        return;
    }
    
    document.getElementById('newsId').value = item.id;
    document.getElementById('newsTitle').value = item.title;
    document.getElementById('newsDate').value = item.date;
    document.getElementById('newsImage').value = item.image;
    document.getElementById('newsFbLink').value = item.fbLink || '';
    document.getElementById('newsContent').value = item.content;
    
    // فتح المودال
    var myModal = new bootstrap.Modal(document.getElementById('addNewsModal'));
    myModal.show();
};

// حفظ الخبر (إضافة جديد أو تحديث)
window.saveNews = function() {
    const id = document.getElementById('newsId').value;
    const title = document.getElementById('newsTitle').value;
    const date = document.getElementById('newsDate').value;
    const image = document.getElementById('newsImage').value || 'https://source.unsplash.com/600x400/?news';
    const fbLink = document.getElementById('newsFbLink').value;
    const content = document.getElementById('newsContent').value;

    let news = getData('newsList', []);
    const userRole = sessionStorage.getItem('userRole');
    const currentUsername = sessionStorage.getItem('username');

    if (id) {
        // تحديث خبر موجود
        const index = news.findIndex(n => n.id == id);
        if (index !== -1) {
            const canModify = userRole === 'admin' || (userRole === 'editor' && news[index].author === currentUsername);
            if (!canModify) {
                alert('ليس لديك الصلاحية لتعديل هذا الخبر.');
                return;
            }
            // عند التحديث، لا نغير الكاتب الأصلي للخبر
            news[index] = { ...news[index], title, date, image, fbLink, content };
        }
    } else {
        // إضافة خبر جديد
        const newId = news.length > 0 ? Math.max(...news.map(n => n.id)) + 1 : 1;
        news.unshift({ // unshift لإضافة الخبر في بداية القائمة
            id: newId,
            title, date, image, fbLink, content,
            author: currentUsername // تحديد كاتب الخبر
        });
    }

    saveData('newsList', news);
    location.reload(); // إعادة تحميل الصفحة لتحديث الجدول وإغلاق المودال
};

// --- وظائف إدارة اللجان ---

function loadCommittees() {
    let committees = getData('committeesList', typeof committeesData !== 'undefined' ? committeesData : []);

    const tableBody = document.getElementById('committeesTableBody');
    const countElement = document.getElementById('total-committees-count');
    
    if (tableBody) tableBody.innerHTML = '';
    
    if (committees) {
        if (countElement) countElement.innerText = committees.length;
        const userRole = sessionStorage.getItem('userRole');
        
        committees.forEach((committee) => {
            let actionsHtml = '';
            if (userRole === 'admin') {
                actionsHtml = `
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editCommittee(${committee.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteCommittee(${committee.id})"><i class="fas fa-trash-alt"></i></button>
                `;
            }
            const row = `
                <tr>
                    <th scope="row">${committee.id}</th>
                    <td>${committee.name}</td>
                    <td>${committee.description}</td>
                    <td>${actionsHtml}</td>
                </tr>
            `;
            if (tableBody) tableBody.innerHTML += row;
        });
    }
}

window.deleteCommittee = function(id) {
    if (sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }
    if(confirm('هل أنت متأكد من حذف هذه اللجنة؟')) {
        let committees = getData('committeesList', []);
        committees = committees.filter(c => c.id !== id);
        saveData('committeesList', committees);
        loadCommittees();
    }
};

window.editCommittee = function(id) {
    let committees = getData('committeesList', []);
    const committee = committees.find(c => c.id === id);
    
    if(committee) {
        document.getElementById('committeeId').value = committee.id;
        document.getElementById('committeeName').value = committee.name;
        document.getElementById('committeeDescription').value = committee.description;
        
        var myModal = new bootstrap.Modal(document.getElementById('addCommitteeModal'));
        myModal.show();
    }
};

window.saveCommittee = function() {
    if (sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }

    const id = document.getElementById('committeeId').value;
    const name = document.getElementById('committeeName').value;
    const description = document.getElementById('committeeDescription').value;

    let committees = getData('committeesList', []);

    if (id) {
        const index = committees.findIndex(c => c.id == id);
        if (index !== -1) {
            committees[index] = { ...committees[index], name, description };
        }
    } else {
        const newId = committees.length > 0 ? Math.max(...committees.map(c => c.id)) + 1 : 1;
        committees.push({ id: newId, name, description });
    }

    saveData('committeesList', committees);
    location.reload();
};

// --- وظائف إدارة التصويت (المسؤول) ---

function loadVotes() {
    const votes = getData('votesList', []);
    const userRole = sessionStorage.getItem('userRole');
    const username = sessionStorage.getItem('username');

    const tableBody = document.getElementById('votesTableBody');
    const adminTable = document.getElementById('admin-votes-table');
    const userCards = document.getElementById('user-votes-cards');
    const createBtn = document.getElementById('btn-create-vote');
    const countElement = document.getElementById('total-votes-count');

    if (countElement) countElement.innerText = votes.length;

    if (userRole === 'admin' || userRole === 'editor') {
        // عرض واجهة الإدارة
        if (adminTable) adminTable.classList.remove('d-none');
        if (userCards) userCards.classList.add('d-none');
        if (createBtn) createBtn.classList.remove('d-none');
        
        if (tableBody) {
            tableBody.innerHTML = '';
            votes.forEach(vote => {
                let statusBadge = vote.status === 'active' ? '<span class="badge bg-success">نشط</span>' : 
                                 (vote.status === 'closed' ? '<span class="badge bg-danger">مغلق</span>' : '<span class="badge bg-secondary">مسودة</span>');
                
                let actionsHtml = `
                    <button class="btn btn-sm btn-outline-info me-1" onclick="showVoteResults(${vote.id})" title="النتائج"><i class="fas fa-chart-bar"></i></button>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editVote(${vote.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteVote(${vote.id})" title="حذف"><i class="fas fa-trash-alt"></i></button>
                `;
                tableBody.innerHTML += `<tr><td>${vote.id}</td><td>${vote.title}</td><td>${statusBadge}</td><td>${actionsHtml}</td></tr>`;
            });
        }
    } else {
        // عرض واجهة المستخدم (بطاقات)
        if (adminTable) adminTable.classList.add('d-none');
        if (userCards) userCards.classList.remove('d-none');
        if (createBtn) createBtn.classList.add('d-none');

        if (userCards) {
            userCards.innerHTML = '';
            votes.filter(v => v.status !== 'draft').forEach(vote => {
                // التحقق من التصويت يدعم كلاً من النصوص والأجسام (للتوافق مع البيانات القديمة)
                const hasVoted = vote.voters && vote.voters.some(v => 
                    (typeof v === 'string' ? v === username : v.name === username)
                );
                const isClosed = vote.status === 'closed';

                let footerContent = '';
                if (isClosed) {
                    footerContent = `<button class="btn btn-info btn-sm w-100" onclick="showVoteResults(${vote.id})">عرض النتائج النهائية</button>`;
                } else if (hasVoted) {
                    footerContent = `<div class="alert alert-success py-1 mb-0 text-center small">تم استلام صوتك بنجاح ✅</div>`;
                } else {
                    footerContent = `
                        <div class="btn-group w-100">
                            <button class="btn btn-outline-success btn-sm" onclick="castVote(${vote.id}, 'yes')">موافق</button>
                            <button class="btn btn-outline-danger btn-sm" onclick="castVote(${vote.id}, 'no')">معارض</button>
                            <button class="btn btn-outline-secondary btn-sm" onclick="castVote(${vote.id}, 'abstain')">ممتنع</button>
                        </div>`;
                }

                userCards.innerHTML += `
                    <div class="col-md-6">
                        <div class="card shadow-sm border-0 h-100">
                            <div class="card-body">
                                <h5 class="card-title fw-bold text-primary">${vote.title}</h5>
                                <p class="card-text text-muted small" style="min-height: 50px;">${vote.description.substring(0, 150)}...</p>
                                ${footerContent}
                            </div>
                        </div>
                    </div>`;
            });
        }
    }
}

window.castVote = function(voteId, option) {
    const username = sessionStorage.getItem('username');
    let votes = getData('votesList', []);
    let vote = votes.find(v => v.id === voteId);
    
    if (vote.voters && vote.voters.some(v => (typeof v === 'string' ? v === username : v.name === username))) {
        return alert("لقد قمت بالتصويت مسبقاً.");
    }

    const verifyModal = new bootstrap.Modal(document.getElementById('voterFaceAuthModal'));
    verifyModal.show();

    verifyVoterFace(() => {
        let currentVotes = getData('votesList', []);
        let currentVote = currentVotes.find(v => v.id === voteId);
        
        if (!currentVote.results) currentVote.results = { yes: 0, no: 0, abstain: 0 };
        currentVote.results[option]++;
        if (!currentVote.voters) currentVote.voters = [];
        // تخزين اسم المستخدم مع الخيار لعرضه في شاشة النتائج المباشرة
        currentVote.voters.push({ name: username, choice: option });

        saveData('votesList', currentVotes);
        
        setTimeout(() => {
            verifyModal.hide();
            loadVotes();
            alert("تم تأكيد هويتك بنجاح. تم تسجيل صوتك.");
        }, 1000);
    });
};

window.showVoteResults = function(voteId) {
    const votes = getData('votesList', []);
    const vote = votes.find(v => v.id === voteId);
    if (!vote) return;

    document.getElementById('resultVoteTitle').innerText = vote.title;
    const results = vote.results || { yes: 0, no: 0, abstain: 0 };
    const total = results.yes + results.no + results.abstain;
    document.getElementById('totalVotersCount').innerText = total;

    const getPercent = (val) => total === 0 ? 0 : Math.round((val / total) * 100);

    const container = document.getElementById('resultsStats');
    container.innerHTML = `
        <div class="mb-3">
            <div class="d-flex justify-content-between mb-1"><span>موافق (${results.yes})</span><span>${getPercent(results.yes)}%</span></div>
            <div class="progress"><div class="progress-bar bg-success" style="width: ${getPercent(results.yes)}%"></div></div>
        </div>
        <div class="mb-3">
            <div class="d-flex justify-content-between mb-1"><span>معارض (${results.no})</span><span>${getPercent(results.no)}%</span></div>
            <div class="progress"><div class="progress-bar bg-danger" style="width: ${getPercent(results.no)}%"></div></div>
        </div>
        <div class="mb-3">
            <div class="d-flex justify-content-between mb-1"><span>ممتنع (${results.abstain})</span><span>${getPercent(results.abstain)}%</span></div>
            <div class="progress"><div class="progress-bar bg-secondary" style="width: ${getPercent(results.abstain)}%"></div></div>
        </div>
    `;

    new bootstrap.Modal(document.getElementById('voteResultsModal')).show();
};

window.saveVote = function() {
    const userRole = sessionStorage.getItem('userRole');
    if (userRole !== 'admin' && userRole !== 'editor') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }

    const id = document.getElementById('voteId').value;
    const title = document.getElementById('voteTitle').value;
    const description = document.getElementById('voteDescription').value;
    const startDate = document.getElementById('voteStartDate').value;
    const endDate = document.getElementById('voteEndDate').value;
    const status = document.getElementById('voteStatus').value;

    if (!title || !description || !startDate || !endDate) return alert("يرجى ملء كافة الحقول الأساسية");

    let votes = getData('votesList', []);

    if (id) {
        const index = votes.findIndex(v => v.id == id);
        if (index !== -1) votes[index] = { ...votes[index], title, description, startDate, endDate, status };
    } else {
        const newId = votes.length > 0 ? Math.max(...votes.map(v => v.id)) + 1 : 1;
        votes.push({ id: newId, title, description, startDate, endDate, status, results: { yes: 0, no: 0, abstain: 0 } });
    }

    saveData('votesList', votes);
    location.reload();
};

window.editVote = function(id) {
    const userRole = sessionStorage.getItem('userRole');
    if (userRole !== 'admin' && userRole !== 'editor') {
        return;
    }
    let votes = getData('votesList', []);
    const vote = votes.find(v => v.id === id);
    if (vote) {
        document.getElementById('voteId').value = vote.id;
        document.getElementById('voteTitle').value = vote.title;
        document.getElementById('voteDescription').value = vote.description;
        document.getElementById('voteStartDate').value = vote.startDate;
        document.getElementById('voteEndDate').value = vote.endDate;
        document.getElementById('voteStatus').value = vote.status;
        new bootstrap.Modal(document.getElementById('addVoteModal')).show();
    }
};

window.deleteVote = function(id) {
    const userRole = sessionStorage.getItem('userRole');
    const username = sessionStorage.getItem('username');

    if (userRole !== 'admin' && userRole !== 'editor') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }

    let votes = getData('votesList', []);
    const voteToDelete = votes.find(v => v.id === id);

    if (!confirm(`هل أنت متأكد من حذف جلسة التصويت: "${voteToDelete ? voteToDelete.title : id}"؟ يمكن القيام بذلك في أي وقت.`)) return;

    saveData('votesList', votes.filter(v => v.id !== id));
    
    // توثيق العملية في سجل النظام (Audit Log)
    saveLocalLog("حذف مادة تصويت", `قام ${username} بحذف الجلسة: ${voteToDelete ? voteToDelete.title : id}`);
    
    loadVotes();
    if (userRole === 'admin') loadAdminLogs(); // تحديث قائمة السجلات المعروضة للمسؤول
};

// --- وظائف إدارة الرسائل ---

function loadMessages(filterType = 'all') {
    const userRole = sessionStorage.getItem('userRole');
    const currentUsername = sessionStorage.getItem('username');
    const messages = getData('contactMessages', []);
    
    // تحديد الجدول الصحيح (للمسؤول أو للمستخدم العادي)
    const tableBodyId = userRole === 'user' ? 'userMessagesTableBody' : 'messagesTableBody';
    const tableBody = document.getElementById(tableBodyId);
    const countElement = document.getElementById('total-messages-count');

    // إذا كان مستخدماً عادياً، يرى رسائله فقط (بناءً على الاسم المسجل)
    let filteredMessages = (userRole === 'user') 
        ? messages.filter(msg => msg.senderUsername === currentUsername)
        : [...messages];

    if (countElement) countElement.innerText = filteredMessages.length;

    if (filterType !== 'all') {
        filteredMessages = filteredMessages.filter(msg => msg.type === filterType);
    }

    if (tableBody) {
        tableBody.innerHTML = '';
        if (filteredMessages.length === 0) {
            const messageText = filterType === 'all' ? 'لا توجد رسائل' : 'لا توجد نتائج لهذا الفلتر.';
            tableBody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-3">${messageText}</td></tr>`;
            return;
        }

        filteredMessages.forEach((msg) => {
            let typeBadge = '<span class="badge bg-secondary">عام</span>';
            if (msg.type === 'suggestion') typeBadge = '<span class="badge bg-success">اقتراح</span>';
            else if (msg.type === 'complaint') typeBadge = '<span class="badge bg-danger">شكوى</span>';
            else if (msg.type === 'inquiry') typeBadge = '<span class="badge bg-info text-dark">استفسار</span>';

            // منطق عرض الحالة (Status)
            let statusHtml = '';
            const status = msg.status || 'pending';
            
            if (userRole === 'user') {
                // للمستخدم: عرض شارة ملونة فقط
                const statusLabels = { 'pending': 'قيد الانتظار', 'processing': 'قيد المعالجة', 'replied': 'تم الرد' };
                const statusColors = { 'pending': 'bg-warning text-dark', 'processing': 'bg-info text-dark', 'replied': 'bg-success' };
                statusHtml = `<span class="badge ${statusColors[status]}">${statusLabels[status]}</span>`;
            } else {
                // للمسؤول: عرض قائمة منسدلة لتغيير الحالة
                statusHtml = `
                    <select class="form-select form-select-sm" onchange="updateMessageStatus(${msg.id}, this.value)">
                        <option value="pending" ${status === 'pending' ? 'selected' : ''}>قيد الانتظار</option>
                        <option value="processing" ${status === 'processing' ? 'selected' : ''}>قيد المعالجة</option>
                        <option value="replied" ${status === 'replied' ? 'selected' : ''}>تم الرد</option>
                    </select>
                `;
            }

            let actionsHtml = `<a href="mailto:${msg.email}?subject=Re: ${encodeURIComponent(msg.subject)}" class="btn btn-sm btn-outline-success me-1" title="رد على الرسالة"><i class="fas fa-reply"></i></a>`;
            if (userRole === 'admin') {
                actionsHtml += ` <button class="btn btn-sm btn-outline-danger" onclick="deleteMessage(${msg.id})" title="حذف الرسالة"><i class="fas fa-trash-alt"></i></button>`;
            }

            let row = '';
            if (userRole === 'user') {
                row = `<tr><td>${msg.date}</td><td>${typeBadge}</td><td>${msg.subject}</td><td>${statusHtml}</td></tr>`;
            } else {
                row = `
                    <tr>
                        <td>${msg.date}</td>
                        <td>${msg.name}<br><small class="text-muted">${msg.email}</small></td>
                        <td>${typeBadge}</td>
                        <td>${msg.subject}</td>
                        <td>${statusHtml}</td>
                        <td><div style="max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${msg.message}">${msg.message}</div></td>
                        <td class="text-nowrap">${actionsHtml}</td>
                    </tr>`;
            }
            tableBody.innerHTML += row;
        });
    }
}

// دالة تحديث حالة الرسالة
window.updateMessageStatus = function(id, newStatus) {
    let messages = getData('contactMessages', []);
    const index = messages.findIndex(m => m.id == id);
    if (index !== -1) {
        messages[index].status = newStatus;
        saveData('contactMessages', messages);
        // لا حاجة لإعادة التحميل، فقط إشعار بسيط أو تركها كما هي
    }
};

// دالة حفظ رسالة المستخدم من لوحة التحكم
window.saveUserRequest = function() {
    const name = document.getElementById('userContactName').value;
    const email = document.getElementById('userContactEmail').value;
    const type = document.getElementById('userContactType').value;
    const subject = document.getElementById('userContactSubject').value;
    const message = document.getElementById('userContactMessage').value;
    const currentUsername = sessionStorage.getItem('username');

    if (!subject || !message) {
        alert('يرجى ملء كافة الحقول المطلوبة.');
        return;
    }

    let messages = getData('contactMessages', []);
    messages.unshift({ 
        id: Date.now(), 
        date: new Date().toLocaleDateString('fr-CA'), 
        name, 
        email, 
        type, 
        subject, 
        message,
        senderUsername: currentUsername, // لتمييز صاحب الرسالة
        status: 'pending' // الحالة الافتراضية
    });
    saveData('contactMessages', messages);

    alert('تم إرسال طلبك بنجاح!');
    location.reload();
};

window.deleteMessage = function(id) {
    if (sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }
    if(confirm('هل أنت متأكد من حذف هذه الرسالة؟')) {
        let messages = getData('contactMessages', []);
        messages = messages.filter(m => m.id !== id);
        saveData('contactMessages', messages);
        loadMessages(currentMessageFilter);
    }
};

window.exportMessagesToCSV = function() {
    if (sessionStorage.getItem('userRole') !== 'admin') {
        alert('ليس لديك الصلاحية للقيام بهذا الإجراء.');
        return;
    }

    const messages = getData('contactMessages', []);
    
    // تطبيق الفلتر الحالي
    const filteredMessages = (currentMessageFilter === 'all')
        ? messages
        : messages.filter(msg => msg.type === currentMessageFilter);

    if (filteredMessages.length === 0) {
        alert('لا توجد رسائل لتصديرها.');
        return;
    }

    // تحويل قيم النوع إلى العربية
    const typeMap = {
        suggestion: 'اقتراح',
        complaint: 'شكوى',
        inquiry: 'استفسار',
        other: 'آخر'
    };

    const headers = ['ID', 'التاريخ', 'الاسم', 'البريد الإلكتروني', 'النوع', 'الموضوع', 'الرسالة'];
    const csvHeader = headers.join(',') + '\n';

    const csvRows = filteredMessages.map(msg => {
        return [ 
            msg.id, 
            formatCSVField(msg.date), 
            formatCSVField(msg.name), 
            formatCSVField(msg.email), 
            formatCSVField(typeMap[msg.type] || msg.type || 'عام'), 
            formatCSVField(msg.subject), 
            formatCSVField(msg.message) 
        ].join(',');
    }).join('\n');

    downloadCSV(csvHeader + csvRows, "parliament_messages.csv");
};