import mysql.connector
from mysql.connector import Error

def get_connection():
    """
    إنشاء اتصال مع قاعدة بيانات XAMPP MySQL
    """
    try:
        # إعدادات XAMPP الافتراضية
        connection = mysql.connector.connect(
            host='localhost',
            user='root',         # المستخدم الافتراضي في XAMPP هو root
            password='',         # كلمة المرور الافتراضية تكون فارغة
            database='assemble_nationale_tchad' # يفضل تغيير المسافات لشرطات سفلية في MySQL
        )
        
        if connection.is_connected():
            # ضبط التشفير ليدعم اللغة العربية بشكل صحيح
            connection.set_charset_collation('utf8mb4', 'utf8mb4_unicode_ci')
            return connection

    except Error as e:
        print(f"خطأ في الاتصال بقاعدة البيانات: {e}")
        return None

def execute_query(query, params=None):
    """دالة مساعدة لتنفيذ الاستعلامات"""
    conn = get_connection()
    if conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute(query, params or ())
            result = cursor.fetchall()
            conn.commit()
            return result
        except Error as e:
            print(f"خطأ في الاستعلام: {e}")
        finally:
            cursor.close()
            conn.close()
    return None