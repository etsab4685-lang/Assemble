import cv2
import face_recognition
import numpy as np
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import base64
import json
import os
import time
import datetime
from cryptography.fernet import Fernet
from db_config import execute_query, get_connection # استيراد دالات قاعدة البيانات

app = Flask(__name__)
CORS(app)  # للسماح بالاتصال من صفحة الويب

# --- قسم التشفير ---
# توليد مفتاح تشفير (يجب حفظه في مكان آمن وعدم ضياعه)
KEY_FILE = "secret.key"
if not os.path.exists(KEY_FILE):
    key = Fernet.generate_key()
    with open(KEY_FILE, "wb") as kf:
        kf.write(key)
else:
    with open(KEY_FILE, "rb") as kf:
        key = kf.read()

cipher_suite = Fernet(key) # مفتاح التشفير
PRIMITIVE_DIR = "primitive_faces"
PENDING_DIR = "pending_requests"
LOG_FILE = "admin_actions.log"

def log_admin_action(action, details):
    """تسجيل عمليات المسؤول في ملف نصي مع الطابع الزمني"""
    timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_entry = f"[{timestamp}] ACTION: {action} | DETAILS: {details}\n"
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(log_entry)
    except Exception as e:
        print(f"خطأ في الكتابة في السجل: {e}")

if not os.path.exists(PENDING_DIR):
    os.makedirs(PENDING_DIR)
primitive_encodings = []
def get_single_user_face_from_db(username):
    """جلب بصمة الوجه المشفرة من قاعدة البيانات"""
    # استعلام للبحث عن المستخدم
    result = execute_query("SELECT face_descriptor FROM users WHERE username = %s", (username,))
    if result:
        # نفترض أن البصمة مخزنة كنص مشفر في عمود face_descriptor
        encrypted_blob = result[0]['face_descriptor']
        # فك تشفير البيانات الحيوية قبل استخدامها
        decrypted_json = cipher_suite.decrypt(encrypted_blob.encode())
        return json.loads(decrypted_json.decode())
    return None # لا يوجد بصمة وجه لهذا المستخدم

def load_primitive_faces():
    """تحميل صور الوجه البدائية من المجلد المخصص"""
    global primitive_encodings
    primitive_encodings = []
    if not os.path.exists(PRIMITIVE_DIR):
        os.makedirs(PRIMITIVE_DIR)
        print(f"تم إنشاء مجلد {PRIMITIVE_DIR}. ضع صور المسؤولين فيه للدخول المباشر.")
        return

    for filename in os.listdir(PRIMITIVE_DIR):
        if filename.lower().endswith((".jpg", ".png", ".jpeg")):
            path = os.path.join(PRIMITIVE_DIR, filename)
            image = face_recognition.load_image_file(path)
            encodings = face_recognition.face_encodings(image)
            if encodings:
                primitive_encodings.append(encodings[0])
    print(f"تم تحميل {len(primitive_encodings)} بصمة وجه بدائية للوصول السريع.")

def save_user_face_to_db(username, face_encoding_list):
    """
    تشفير بصمة الوجه وحفظها في قاعدة البيانات.
    إذا كان المستخدم موجوداً، يتم تحديث بصمته.
    إذا لم يكن موجوداً، يتم إنشاء سجل جديد للمستخدم بكلمة مرور افتراضية ودور 'user'.
    """
    try:
        # تشفير بصمة الوجه
        json_encoding = json.dumps(face_encoding_list).encode()
        encrypted_encoding = cipher_suite.encrypt(json_encoding)
        
        # التحقق مما إذا كان المستخدم موجوداً بالفعل
        user_exists = execute_query("SELECT id FROM users WHERE username = %s", (username,), fetch_one=True)
        
        if user_exists:
            # تحديث بصمة الوجه للمستخدم الموجود
            sql = "UPDATE users SET face_descriptor = %s WHERE username = %s"
            execute_query(sql, (encrypted_encoding, username))
            print(f"تم تحديث بصمة وجه المستخدم: {username}")
        else:
            # إنشاء مستخدم جديد إذا لم يكن موجوداً
            # يمكن تعديل كلمة المرور والدور الافتراضي حسب الحاجة
            sql = "INSERT INTO users (username, password, role, face_descriptor) VALUES (%s, %s, %s, %s)"
            execute_query(sql, (username, "default_password", "user", encrypted_encoding))
            print(f"تم إنشاء مستخدم جديد ({username}) وحفظ بصمة وجهه.")
        return True
    except Exception as e:
        print(f"خطأ في حفظ بصمة الوجه للمستخدم {username}: {e}")
        return False

def load_all_user_faces_from_db():
    """
    تحميل جميع بصمات الوجه المسجلة من قاعدة البيانات وفك تشفيرها.
    يعيد قاموساً يربط اسم المستخدم ببصمة وجهه (كقائمة).
    """
    known_faces = {}
    try:
        results = execute_query("SELECT username, face_descriptor FROM users WHERE face_descriptor IS NOT NULL")
        if results:
            for row in results:
                username = row['username']
                encrypted_blob = row['face_descriptor']
                # فك تشفير البيانات الحيوية
                decrypted_json = cipher_suite.decrypt(encrypted_blob).decode()
                known_faces[username] = json.loads(decrypted_json)
    except Exception as e:
        print(f"خطأ في تحميل بصمات الوجه من قاعدة البيانات: {e}")
    return known_faces

# --- منطق التعرف على الوجه ---

@app.route('/verify_face', methods=['POST'])
def verify_face():
    try:
        data = request.json
        image_data = data['image'].split(",")[1]
        username = data['username']

        # تحويل الصورة من Base64 إلى OpenCV format
        img_bytes = base64.b64decode(image_data)
        nparr = np.frombuffer(img_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

        # استخراج بصمة الوجه من الصورة الحالية
        current_encodings = face_recognition.face_encodings(rgb_img)
        if not current_encodings:
            return jsonify({"status": "error", "message": "لم يتم اكتشاف وجه"}), 400

        identified_users = []
        known_faces_from_db = load_all_user_faces_from_db()
        
        # تجهيز بيانات قاعدة البيانات للمقارنة الجماعية
        db_usernames = list(known_faces_from_db.keys())
        db_encodings = [np.array(known_faces_from_db[name]) for name in db_usernames]

        for encoding in current_encodings:
            is_identified = False
            
            # 1. التحقق من الصور البدائية (الماستر)
            if primitive_encodings:
                master_matches = face_recognition.compare_faces(primitive_encodings, encoding, tolerance=0.5)
                if any(master_matches):
                    identified_users.append({"name": "مسؤول النظام", "role": "master"})
                    is_identified = True
            
            # 2. التحقق من قاعدة البيانات العادية
            if not is_identified and db_encodings:
                matches = face_recognition.compare_faces(db_encodings, encoding, tolerance=0.5)
                if any(matches):
                    first_match_index = matches.index(True)
                    identified_users.append({"name": db_usernames[first_match_index], "role": "user"})
                    is_identified = True
        
        if identified_users:
            return jsonify({
                "status": "success", 
                "message": f"تم التعرف على {len(identified_users)} شخص",
                "users": identified_users
            })
        else:
            # إذا كان الوجه غير معروف، نحفظه كطلب معلق
            request_id = f"req_{int(time.time())}"
            img_path = os.path.join(PENDING_DIR, f"{request_id}.jpg")
            with open(img_path, "wb") as f:
                f.write(img_bytes)
            
            return jsonify({
                "status": "pending", 
                "message": "وجه غير معروف. تم إرسال صورتك للمسؤول للموافقة.",
                "request_id": request_id
            })

    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/register_face', methods=['POST'])
def register_face():
    """تسجيل بصمة وجه جديدة مشفرة"""
    data = request.json
    username = data['username']
    image_data = data['image'].split(",")[1]

    img_bytes = base64.b64decode(image_data)
    nparr = np.frombuffer(img_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

    encodings = face_recognition.face_encodings(rgb_img)
    if encodings:
        encoding_list = encodings[0].tolist()
        # حفظ بصمة الوجه المشفرة في قاعدة البيانات
        save_user_face_to_db(username, encoding_list)
        
        return jsonify({"status": "success", "message": "تم تشفير وحفظ البصمة"})
    
    return jsonify({"status": "error", "message": "فشل استخراج البصمة"}), 400

@app.route('/add_primitive', methods=['POST'])
def add_primitive():
    """endpoint لإضافة صورة وجه الحالية كبصمة بدائية"""
    try:
        data = request.json
        image_data = data['image'].split(",")[1]
        name = data.get('name', 'master_face')
        
        img_bytes = base64.b64decode(image_data)
        path = os.path.join(PRIMITIVE_DIR, f"{name}_{int(os.time.time())}.jpg")
        with open(path, "wb") as f:
            f.write(img_bytes)
        
        load_primitive_faces() # إعادة تحميل الصور
        log_admin_action("ADD_PRIMITIVE", f"تمت إضافة بصمة نظام جديدة باسم: {name}")
        return jsonify({"status": "success", "message": "تمت إضافة صورة البدائية بنجاح"})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/get_pending_requests', methods=['GET'])
def get_pending_requests():
    """جلب قائمة طلبات الدخول المعلقة للمسؤول"""
    requests = []
    for filename in os.listdir(PENDING_DIR):
        if filename.endswith(".jpg"):
            requests.append({
                "id": filename.replace(".jpg", ""),
                "image": f"data:image/jpeg;base64,{base64.b64encode(open(os.path.join(PENDING_DIR, filename), 'rb').read()).decode()}"
            })
    return jsonify(requests)

@app.route('/approve_request', methods=['POST'])
def approve_request():
    """موافقة المسؤول على وجه معين وإضافته للنظام"""
    data = request.json
    req_id = data['request_id']
    username = data['username']
    
    img_path = os.path.join(PENDING_DIR, f"{req_id}.jpg")
    if not os.path.exists(img_path):
        return jsonify({"status": "error", "message": "الطلب غير موجود"}), 404

    # استخراج البصمة وحفظها
    image = face_recognition.load_image_file(img_path)
    encodings = face_recognition.face_encodings(image)
    
    if encodings:
        save_user_face_to_db(username, encodings[0].tolist())
        
        # مسح الصورة من المعلقات بعد الموافقة
        os.remove(img_path)
        log_admin_action("APPROVE_REQUEST", f"الموافقة على المستخدم: {username} (ID الطلب: {req_id})")
        return jsonify({"status": "success", "message": f"تم تفعيل حساب {username} بنجاح"})
    
    return jsonify({"status": "error", "message": "فشل استخراج بصمة الوجه من الصورة"}), 400

@app.route('/reject_request', methods=['POST'])
def reject_request():
    """رفض طلب الدخول"""
    req_id = request.json['request_id']
    img_path = os.path.join(PENDING_DIR, f"{req_id}.jpg")
    if os.path.exists(img_path):
        os.remove(img_path)
    log_admin_action("REJECT_REQUEST", f"تم رفض طلب الدخول ذو المعرف: {req_id}")
    return jsonify({"status": "success"})

@app.route('/get_admin_logs', methods=['GET'])
def get_admin_logs():
    """جلب محتويات ملف السجل للمسؤول"""
    if not os.path.exists(LOG_FILE):
        return jsonify({"status": "error", "message": "ملف السجل غير موجود"}), 404
    try:
        with open(LOG_FILE, "r", encoding="utf-8") as f:
            logs = f.readlines()
        # إرجاع السجلات بترتيب عكسي (الأحدث أولاً)
        return jsonify({"status": "success", "logs": [line.strip() for line in logs[::-1]]})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/download_admin_logs', methods=['GET'])
def download_admin_logs():
    """إرسال ملف السجل للتحميل كملف نصي"""
    if not os.path.exists(LOG_FILE):
        return jsonify({"status": "error", "message": "ملف السجل غير موجود"}), 404
    return send_file(LOG_FILE, as_attachment=True)

@app.route('/reject_all_requests', methods=['POST'])
def reject_all_requests():
    """رفض وحذف جميع طلبات الدخول المعلقة دفعة واحدة"""
    try:
        for filename in os.listdir(PENDING_DIR):
            file_path = os.path.join(PENDING_DIR, filename)
            if os.path.isfile(file_path):
                os.remove(file_path)
        log_admin_action("REJECT_ALL", "تم تنظيف قائمة الطلبات المعلقة ورفض الجميع")
        return jsonify({"status": "success", "message": "تم رفض جميع الطلبات بنجاح"})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    load_primitive_faces() # تحميل الصور البدائية عند بدء التشغيل
    print("خادم التشفير والتعرف على الوجه يعمل...")
    app.run(host='0.0.0.0', port=5000, debug=False)