// js/profile.js

document.addEventListener('DOMContentLoaded', function() {
    // 1. التحقق من تسجيل الدخول
    if (sessionStorage.getItem('isLoggedIn') !== 'true') {
        window.location.href = 'login.html';
        return;
    }

    // 2. جلب عناصر الواجهة
    const usernameInput = document.getElementById('profileUsername');
    const positionInput = document.getElementById('profilePosition');
    const bioInput = document.getElementById('profileBio');
    const imageFileInput = document.getElementById('profileImageFile');
    const imagePreview = document.getElementById('profileImagePreview');
    const newPasswordInput = document.getElementById('profileNewPassword');
    const confirmPasswordInput = document.getElementById('profileConfirmPassword');
    const profileForm = document.getElementById('profileForm');
    const messageDiv = document.getElementById('profileMessage');
    
    // عناصر بصمة الوجه
    const startFaceRegBtn = document.getElementById('startFaceReg');
    const captureFaceBtn = document.getElementById('captureFace');
    const faceVideo = document.getElementById('faceVideo');
    const faceStatus = document.getElementById('faceStatus');

    // 3. تحميل بيانات المستخدم الحالي
    const currentUsername = sessionStorage.getItem('username');
    let users = JSON.parse(localStorage.getItem('siteUsers')) || [];
    let currentUser = users.find(u => u.username === currentUsername);

    if (!currentUser) {
        alert('خطأ: لم يتم العثور على المستخدم.');
        window.location.href = 'login.html';
        return;
    }

    // 4. تعبئة النموذج بالبيانات الحالية
    usernameInput.value = currentUser.username;
    positionInput.value = currentUser.position || '';
    bioInput.value = currentUser.bio || '';
    imagePreview.src = currentUser.profileImage || 'https://i.pravatar.cc/150';

    if (currentUser.faceDescriptor) {
        faceStatus.innerText = "بصمة الوجه مسجلة بالفعل ✅";
    }

    // تحديث الصورة المعروضة عند اختيار ملف جديد
    imageFileInput.addEventListener('input', () => {
        const file = imageFileInput.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                imagePreview.src = e.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    // 5. معالجة حفظ التغييرات
    profileForm.addEventListener('submit', function(e) {
        e.preventDefault();
        
        const newPosition = positionInput.value;
        const newBio = bioInput.value;
        const newImage = imagePreview.src; // The preview now holds the new Data URL or old URL
        const newPassword = newPasswordInput.value;
        const confirmPassword = confirmPasswordInput.value;

        // التحقق من كلمة المرور
        if (newPassword && newPassword !== confirmPassword) {
            showMessage('كلمتا المرور الجديدتان غير متطابقتين.', 'danger');
            return;
        }

        // تحديث بيانات المستخدم
        currentUser.position = newPosition;
        currentUser.bio = newBio;
        currentUser.profileImage = newImage;
        if (newPassword) {
            currentUser.password = newPassword;
        }

        // تحديث مصفوفة المستخدمين في localStorage
        const userIndex = users.findIndex(u => u.username === currentUsername);
        if (userIndex !== -1) {
            users[userIndex] = currentUser;
            localStorage.setItem('siteUsers', JSON.stringify(users));
        }

        // تحديث بيانات الجلسة الحالية
        sessionStorage.setItem('userImage', newImage);

        showMessage('تم حفظ التغييرات بنجاح!', 'success');

        newPasswordInput.value = '';
        confirmPasswordInput.value = '';
    });

    function showMessage(msg, type) {
        messageDiv.textContent = msg;
        messageDiv.className = `alert alert-${type} mt-3`;
        messageDiv.classList.remove('d-none');
    }

    // --- منطق تسجيل بصمة الوجه ---
    if (startFaceRegBtn) {
        startFaceRegBtn.addEventListener('click', async () => {
            faceStatus.innerText = "جاري تحميل الأنظمة...";
            startFaceRegBtn.disabled = true;
            try {
                if (!faceapi.nets.ssdMobilenetv1.params) {
                    await Promise.all([
                        faceapi.nets.ssdMobilenetv1.loadFromUri('models'),
                        faceapi.nets.faceLandmark68Net.loadFromUri('models'),
                        faceapi.nets.faceRecognitionNet.loadFromUri('models')
                    ]);
                }
                
                navigator.mediaDevices.getUserMedia({ video: {} })
                    .then(stream => {
                        faceVideo.srcObject = stream;
                        faceVideo.parentElement.classList.remove('d-none');
                        startFaceRegBtn.classList.add('d-none');
                        captureFaceBtn.classList.remove('d-none');
                        faceStatus.innerText = "انظر إلى الكاميرا ثم اضغط التقاط";
                    })
                    .catch(err => {
                        faceStatus.innerText = "فشل الوصول للكاميرا.";
                    });
            } catch (err) {
                faceStatus.innerText = "خطأ في تحميل النماذج.";
            }
        });
    }

    if (captureFaceBtn) {
        captureFaceBtn.addEventListener('click', async () => {
            faceStatus.innerText = "جاري المعالجة...";
            const detection = await faceapi.detectSingleFace(faceVideo)
                .withFaceLandmarks()
                .withFaceDescriptor();

            if (detection) {
                // تحويل Float32Array إلى Array عادي ليتم حفظه في JSON
                const descriptorArray = Array.from(detection.descriptor);

                // --- منطق التحقق من التطابق مع مستخدمين آخرين ---
                const otherUsersDescriptors = users
                    .filter(u => u.faceDescriptor && u.username !== currentUsername)
                    .map(u => new faceapi.LabeledFaceDescriptors(u.username, [new Float32Array(u.faceDescriptor)]));

                if (otherUsersDescriptors.length > 0) {
                    const faceMatcher = new faceapi.FaceMatcher(otherUsersDescriptors, 0.6);
                    const bestMatch = faceMatcher.findBestMatch(detection.descriptor);

                    if (bestMatch.label !== 'unknown') {
                        // حساب نسبة التطابق (كلما قلّت المسافة زاد التطابق)
                        const similarity = Math.round((1 - bestMatch.distance) * 100);
                        
                        if (!confirm(`تنبيه: تم اكتشاف تطابق مع المستخدم "${bestMatch.label}" بنسبة ${similarity}%. هل أنت متأكد أنك تريد استخدام هذه البصمة لحسابك؟`)) {
                            faceStatus.innerText = "تم إلغاء التسجيل بسبب وجود تطابق مع حساب آخر.";
                            return;
                        }
                    }
                }
                
                // تحديث المستخدم في المصفوفة
                const userIndex = users.findIndex(u => u.username === currentUsername);
                if (userIndex !== -1) {
                    users[userIndex].faceDescriptor = descriptorArray;
                    localStorage.setItem('siteUsers', JSON.stringify(users));
                }

                faceStatus.innerText = "تم تسجيل بصمة الوجه بنجاح! ✅";
                faceStatus.classList.add('text-success');
                
                // إيقاف الكاميرا
                if (faceVideo.srcObject) {
                    faceVideo.srcObject.getTracks().forEach(track => track.stop());
                }
                faceVideo.parentElement.classList.add('d-none');
                captureFaceBtn.classList.add('d-none');
                startFaceRegBtn.classList.remove('d-none');
                startFaceRegBtn.innerText = "إعادة تسجيل البصمة";
            } else {
                faceStatus.innerText = "لم يتم اكتشاف وجه بوضوح. حاول مرة أخرى.";
            }
        });
    }
});