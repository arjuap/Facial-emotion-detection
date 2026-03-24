from flask import Flask, render_template, request, jsonify, send_from_directory
from ultralytics import YOLO
import os
os.environ["TF_USE_LEGACY_KERAS"] = "1"
from werkzeug.utils import secure_filename
import cv2
import time
import json
import tempfile
import numpy as np
import librosa
import soundfile as sf
from tf_keras.models import model_from_json

app = Flask(__name__)

# Configuration
UPLOAD_FOLDER = 'uploads'
RESULTS_FOLDER = 'results'
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'}

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['RESULTS_FOLDER'] = RESULTS_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB max file size

# Create necessary directories
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(RESULTS_FOLDER, exist_ok=True)

# Load the trained YOLO model
print("Loading YOLO model...")
model = YOLO("../best.pt")
print("YOLO model loaded successfully!")

# Load the speech emotion model
print("Loading speech emotion model...")
SPEECH_MODEL_JSON = "../Speech-Emotion-Analyzer/model.json"
SPEECH_MODEL_WEIGHTS = "../Speech-Emotion-Analyzer/saved_models/Emotion_Voice_Detection_Model.h5"
SPEECH_LABELS = [
    'female_angry', 'female_calm', 'female_fearful', 'female_happy', 'female_sad',
    'male_angry', 'male_calm', 'male_fearful', 'male_happy', 'male_sad'
]

speech_model = None
try:
    with open(SPEECH_MODEL_JSON, 'r') as f:
        model_json = f.read()
    speech_model = model_from_json(model_json)
    speech_model.load_weights(SPEECH_MODEL_WEIGHTS)
    print("Speech emotion model loaded successfully!")
except Exception as e:
    print(f"Warning: Could not load speech model: {e}")

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/predict', methods=['POST'])
def predict():
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400
    
    file = request.files['file']
    
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    if file and allowed_file(file.filename):
        # Save uploaded file
        filename = secure_filename(file.filename)
        timestamp = str(int(time.time()))
        filename = f"{timestamp}_{filename}"
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        
        try:
            # Run prediction
            results = model.predict(source=filepath, conf=0.25, save=False)
            
            # Process results
            detections = []
            result = results[0]
            
            # Draw bounding boxes on image
            img = cv2.imread(filepath)
            
            for box in result.boxes:
                class_id = int(box.cls[0])
                class_name = result.names[class_id]
                confidence = float(box.conf[0])
                
                # Get box coordinates
                x1, y1, x2, y2 = map(int, box.xyxy[0])
                
                # Draw bounding box
                color = get_emotion_color(class_name)
                cv2.rectangle(img, (x1, y1), (x2, y2), color, 2)
                
                # Draw label
                label = f"{class_name.upper()}: {confidence:.2%}"
                label_size, _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
                cv2.rectangle(img, (x1, y1 - label_size[1] - 10), (x1 + label_size[0], y1), color, -1)
                cv2.putText(img, label, (x1, y1 - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
                
                detections.append({
                    'emotion': class_name,
                    'confidence': round(confidence * 100, 2)
                })
            
            # Save result image
            result_filename = f"result_{filename}"
            result_path = os.path.join(app.config['RESULTS_FOLDER'], result_filename)
            cv2.imwrite(result_path, img)
            
            return jsonify({
                'success': True,
                'detections': detections,
                'result_image': result_filename,
                'original_image': filename
            })
        
        except Exception as e:
            return jsonify({'error': str(e)}), 500
    
    return jsonify({'error': 'Invalid file type'}), 400

@app.route('/predict_speech', methods=['POST'])
def predict_speech():
    if speech_model is None:
        return jsonify({'error': 'Speech model not loaded'}), 500

    if 'file' not in request.files:
        return jsonify({'error': 'No audio file uploaded'}), 400

    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400

    try:
        # Save to a temp file
        suffix = os.path.splitext(file.filename)[1] or '.webm'
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp_path = tmp.name
            file.save(tmp_path)

        # Load audio with librosa (handles webm/mp3/wav/ogg via ffmpeg)
        try:
            audio, sample_rate = librosa.load(tmp_path, duration=2.5, sr=44100, offset=0.5)
        except Exception:
            # fallback: try soundfile then resample
            data, sample_rate = sf.read(tmp_path)
            if data.ndim > 1:
                data = data.mean(axis=1)
            audio = librosa.resample(data.astype(np.float32), orig_sr=sample_rate, target_sr=44100)
            audio = audio[:int(2.5 * 44100)]
            sample_rate = 44100
        finally:
            os.unlink(tmp_path)

        # Extract MFCC features → shape (216,)
        mfcc = librosa.feature.mfcc(y=audio, sr=sample_rate, n_mfcc=13)
        mfcc = np.mean(mfcc, axis=0)
        # Pad or truncate to exactly 216 features
        if mfcc.shape[0] < 216:
            mfcc = np.pad(mfcc, (0, 216 - mfcc.shape[0]))
        else:
            mfcc = mfcc[:216]

        # Reshape for CNN: (1, 216, 1)
        mfcc = mfcc.reshape(1, 216, 1)

        # Predict
        prediction = speech_model.predict(mfcc, verbose=0)
        class_idx = int(np.argmax(prediction[0]))
        confidence = float(np.max(prediction[0])) * 100
        label = SPEECH_LABELS[class_idx]

        # Split label into gender + emotion
        parts = label.split('_', 1)
        gender = parts[0].capitalize()
        emotion = parts[1].capitalize() if len(parts) > 1 else label

        return jsonify({
            'success': True,
            'emotion': emotion,
            'gender': gender,
            'label': label,
            'confidence': round(confidence, 2)
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


def get_emotion_color(emotion):
    """Get BGR color for each emotion"""
    colors = {
        'happy': (0, 255, 0),      # Green
        'sad': (255, 0, 0),         # Blue
        'angry': (0, 0, 255),       # Red
        'fear': (255, 0, 255),      # Magenta
        'surprise': (0, 255, 255),  # Yellow
        'disgust': (128, 0, 128),   # Purple
        'neutral': (128, 128, 128)  # Gray
    }
    return colors.get(emotion.lower(), (255, 255, 255))

@app.route('/results/<filename>')
def get_result(filename):
    return send_from_directory(app.config['RESULTS_FOLDER'], filename)

@app.route('/uploads/<filename>')
def get_upload(filename):
    return send_from_directory(app.config['UPLOAD_FOLDER'], filename)

if __name__ == '__main__':
    print("Starting Facial Emotion Detection Web App...")
    print("Open your browser and go to: http://localhost:3002")
    app.run(host='0.0.0.0', port=3002, debug=True)


