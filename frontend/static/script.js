const uploadBox = document.getElementById('uploadBox');
const fileInput = document.getElementById('fileInput');
const analyzeBtn = document.getElementById('analyzeBtn');
const previewSection = document.getElementById('previewSection');
const previewImage = document.getElementById('previewImage');
const loading = document.getElementById('loading');
const resultsSection = document.getElementById('resultsSection');
const resetBtn = document.getElementById('resetBtn');
const detectionsList = document.getElementById('detectionsList');
const originalImage = document.getElementById('originalImage');
const resultImage = document.getElementById('resultImage');

// Mode switching
const uploadModeBtn = document.getElementById('uploadModeBtn');
const webcamModeBtn = document.getElementById('webcamModeBtn');
const speechModeBtn = document.getElementById('speechModeBtn');
const uploadMode = document.getElementById('uploadMode');
const webcamMode = document.getElementById('webcamMode');
const speechMode = document.getElementById('speechMode');

// Webcam elements
const startWebcamBtn = document.getElementById('startWebcamBtn');
const captureBtn = document.getElementById('captureBtn');
const stopWebcamBtn = document.getElementById('stopWebcamBtn');
const webcamVideo = document.getElementById('webcamVideo');
const webcamCanvas = document.getElementById('webcamCanvas');

let selectedFile = null;
let webcamStream = null;
let mediaRecorder = null;
let audioChunks = [];
let recordTimerInterval = null;
let recordSeconds = 0;
let selectedAudioFile = null;

// Click to upload
uploadBox.addEventListener('click', () => {
    fileInput.click();
});

// File selection
fileInput.addEventListener('change', (e) => {
    handleFile(e.target.files[0]);
});

// Drag and drop
uploadBox.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadBox.classList.add('dragover');
});

uploadBox.addEventListener('dragleave', () => {
    uploadBox.classList.remove('dragover');
});

uploadBox.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadBox.classList.remove('dragover');
    handleFile(e.dataTransfer.files[0]);
});

function handleFile(file) {
    if (!file) return;

    // Validate file type
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/bmp', 'image/webp'];
    if (!validTypes.includes(file.type)) {
        alert('Please upload a valid image file (PNG, JPG, JPEG, GIF, BMP, WEBP)');
        return;
    }

    // Validate file size (16MB)
    if (file.size > 16 * 1024 * 1024) {
        alert('File size must be less than 16MB');
        return;
    }

    selectedFile = file;
    
    // Show preview
    const reader = new FileReader();
    reader.onload = (e) => {
        previewImage.src = e.target.result;
        previewSection.style.display = 'block';
        analyzeBtn.disabled = false;
        
        // Hide results if showing
        resultsSection.style.display = 'none';
    };
    reader.readAsDataURL(file);
}

// Analyze button
analyzeBtn.addEventListener('click', async () => {
    if (!selectedFile) return;

    // Show loading
    previewSection.style.display = 'none';
    loading.style.display = 'block';
    resultsSection.style.display = 'none';
    analyzeBtn.disabled = true;

    // Create form data
    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
        const response = await fetch('/predict', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();

        if (data.success) {
            displayResults(data);
        } else {
            alert('Error: ' + (data.error || 'Unknown error occurred'));
            resetToUpload();
        }
    } catch (error) {
        console.error('Error:', error);
        alert('Failed to analyze image. Please try again.');
        resetToUpload();
    }
});

function displayResults(data) {
    loading.style.display = 'none';
    resultsSection.style.display = 'block';

    // Display images
    originalImage.src = `/uploads/${data.original_image}`;
    resultImage.src = `/results/${data.result_image}`;

    // Display detections
    if (data.detections.length > 0) {
        const emotionCounts = {};
        data.detections.forEach(d => {
            emotionCounts[d.emotion] = (emotionCounts[d.emotion] || 0) + 1;
        });

        detectionsList.innerHTML = `
            <h3>🎯 Detected Emotions (${data.detections.length} face${data.detections.length > 1 ? 's' : ''})</h3>
            ${data.detections.map((detection, index) => `
                <div class="detection-item">
                    <div>
                        <span class="emotion-name emotion-${detection.emotion}">
                            ${getEmotionEmoji(detection.emotion)} ${detection.emotion}
                        </span>
                    </div>
                    <div class="emotion-badge badge-${detection.emotion}">
                        ${detection.confidence}%
                    </div>
                </div>
            `).join('')}
        `;
    } else {
        detectionsList.innerHTML = `
            <h3>No faces detected</h3>
            <p>Try uploading a different image with visible faces.</p>
        `;
    }
}

function getEmotionEmoji(emotion) {
    const emojis = {
        'happy': '😊',
        'sad': '😢',
        'angry': '😠',
        'fear': '😨',
        'surprise': '😲',
        'disgust': '🤢',
        'neutral': '😐'
    };
    return emojis[emotion.toLowerCase()] || '😶';
}

function resetToUpload() {
    previewSection.style.display = 'none';
    loading.style.display = 'none';
    resultsSection.style.display = 'none';
    analyzeBtn.disabled = true;
    selectedFile = null;
    fileInput.value = '';
}

// Reset button
resetBtn.addEventListener('click', () => {
    resetToUpload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ===== WEBCAM FUNCTIONALITY =====

// Mode switching
uploadModeBtn.addEventListener('click', () => {
    uploadModeBtn.classList.add('active');
    webcamModeBtn.classList.remove('active');
    speechModeBtn.classList.remove('active');
    uploadMode.style.display = 'block';
    webcamMode.style.display = 'none';
    speechMode.style.display = 'none';
    stopWebcam();
    resetToUpload();
});

webcamModeBtn.addEventListener('click', () => {
    webcamModeBtn.classList.add('active');
    uploadModeBtn.classList.remove('active');
    speechModeBtn.classList.remove('active');
    webcamMode.style.display = 'block';
    uploadMode.style.display = 'none';
    speechMode.style.display = 'none';
    resetToUpload();
});

speechModeBtn.addEventListener('click', () => {
    speechModeBtn.classList.add('active');
    uploadModeBtn.classList.remove('active');
    webcamModeBtn.classList.remove('active');
    speechMode.style.display = 'block';
    uploadMode.style.display = 'none';
    webcamMode.style.display = 'none';
    stopWebcam();
    resetToUpload();
});

// Start webcam
startWebcamBtn.addEventListener('click', async () => {
    try {
        webcamStream = await navigator.mediaDevices.getUserMedia({ 
            video: { 
                width: { ideal: 1280 },
                height: { ideal: 720 },
                facingMode: 'user'
            } 
        });
        
        webcamVideo.srcObject = webcamStream;
        
        // Update button visibility
        startWebcamBtn.style.display = 'none';
        captureBtn.style.display = 'inline-flex';
        stopWebcamBtn.style.display = 'inline-flex';
        
        // Hide results
        resultsSection.style.display = 'none';
        previewSection.style.display = 'none';
        
    } catch (error) {
        console.error('Error accessing webcam:', error);
        alert('Unable to access webcam. Please ensure you have granted camera permissions and your camera is not in use by another application.');
    }
});

// Stop webcam
stopWebcamBtn.addEventListener('click', () => {
    stopWebcam();
});

function stopWebcam() {
    if (webcamStream) {
        webcamStream.getTracks().forEach(track => track.stop());
        webcamVideo.srcObject = null;
        webcamStream = null;
    }
    
    startWebcamBtn.style.display = 'inline-flex';
    captureBtn.style.display = 'none';
    stopWebcamBtn.style.display = 'none';
}

// ===== SPEECH EMOTION FUNCTIONALITY =====

const recordTabBtn = document.getElementById('recordTabBtn');
const uploadAudioTabBtn = document.getElementById('uploadAudioTabBtn');
const recordPanel = document.getElementById('recordPanel');
const uploadAudioPanel = document.getElementById('uploadAudioPanel');
const startRecordBtn = document.getElementById('startRecordBtn');
const stopRecordBtn = document.getElementById('stopRecordBtn');
const recordIndicator = document.getElementById('recordIndicator');
const recordTimer = document.getElementById('recordTimer');
const audioUploadBox = document.getElementById('audioUploadBox');
const audioFileInput = document.getElementById('audioFileInput');
const analyzeAudioBtn = document.getElementById('analyzeAudioBtn');
const speechLoading = document.getElementById('speechLoading');
const speechResult = document.getElementById('speechResult');
const speechEmoji = document.getElementById('speechEmoji');
const speechEmotionLabel = document.getElementById('speechEmotionLabel');
const speechGenderBadge = document.getElementById('speechGenderBadge');
const speechConfidenceBadge = document.getElementById('speechConfidenceBadge');
const resetSpeechBtn = document.getElementById('resetSpeechBtn');

// Speech sub-tab switching
recordTabBtn.addEventListener('click', () => {
    recordTabBtn.classList.add('active');
    uploadAudioTabBtn.classList.remove('active');
    recordPanel.style.display = 'block';
    uploadAudioPanel.style.display = 'none';
    resetSpeechUI();
});

uploadAudioTabBtn.addEventListener('click', () => {
    uploadAudioTabBtn.classList.add('active');
    recordTabBtn.classList.remove('active');
    uploadAudioPanel.style.display = 'block';
    recordPanel.style.display = 'none';
    resetSpeechUI();
});

// Audio file upload
audioUploadBox.addEventListener('click', () => audioFileInput.click());

audioFileInput.addEventListener('change', (e) => {
    handleAudioFile(e.target.files[0]);
});

audioUploadBox.addEventListener('dragover', (e) => {
    e.preventDefault();
    audioUploadBox.classList.add('dragover');
});

audioUploadBox.addEventListener('dragleave', () => audioUploadBox.classList.remove('dragover'));

audioUploadBox.addEventListener('drop', (e) => {
    e.preventDefault();
    audioUploadBox.classList.remove('dragover');
    handleAudioFile(e.dataTransfer.files[0]);
});

function handleAudioFile(file) {
    if (!file) return;
    const validTypes = ['audio/wav', 'audio/mpeg', 'audio/ogg', 'audio/webm', 'audio/mp3'];
    const validExts = ['.wav', '.mp3', '.ogg', '.webm'];
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!validTypes.includes(file.type) && !validExts.includes(ext)) {
        alert('Please upload a valid audio file (WAV, MP3, OGG, WEBM)');
        return;
    }
    selectedAudioFile = file;
    analyzeAudioBtn.disabled = false;
    audioUploadBox.querySelector('h3').textContent = file.name;
}

analyzeAudioBtn.addEventListener('click', async () => {
    if (!selectedAudioFile) return;
    const ext = selectedAudioFile.name.split('.').pop().toLowerCase();
    if (ext === 'wav') {
        await submitSpeechAudio(selectedAudioFile, selectedAudioFile.name);
    } else {
        try {
            const wavBlob = await convertToWav(selectedAudioFile);
            await submitSpeechAudio(wavBlob, 'audio.wav');
        } catch (e) {
            await submitSpeechAudio(selectedAudioFile, selectedAudioFile.name);
        }
    }
});

// Recording
startRecordBtn.addEventListener('click', async () => {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
        mediaRecorder.onstop = async () => {
            stream.getTracks().forEach(t => t.stop());
            const webmBlob = new Blob(audioChunks, { type: 'audio/webm' });
            try {
                const wavBlob = await convertToWav(webmBlob);
                await submitSpeechAudio(wavBlob, 'recording.wav');
            } catch (e) {
                await submitSpeechAudio(webmBlob, 'recording.webm');
            }
        };
        mediaRecorder.start();

        // UI updates
        startRecordBtn.style.display = 'none';
        stopRecordBtn.style.display = 'inline-flex';
        recordIndicator.style.display = 'flex';
        recordSeconds = 0;
        recordTimer.textContent = '0s';
        recordTimerInterval = setInterval(() => {
            recordSeconds++;
            recordTimer.textContent = recordSeconds + 's';
        }, 1000);
    } catch (err) {
        alert('Microphone access denied or unavailable: ' + err.message);
    }
});

stopRecordBtn.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    clearInterval(recordTimerInterval);
    stopRecordBtn.style.display = 'none';
    startRecordBtn.style.display = 'inline-flex';
    recordIndicator.style.display = 'none';
});

async function submitSpeechAudio(fileOrBlob, filename) {
    speechLoading.style.display = 'block';
    speechResult.style.display = 'none';

    const formData = new FormData();
    formData.append('file', fileOrBlob, filename);

    try {
        const response = await fetch('/predict_speech', { method: 'POST', body: formData });
        const data = await response.json();
        speechLoading.style.display = 'none';
        if (data.success) {
            displaySpeechResult(data);
        } else {
            alert('Error: ' + (data.error || 'Unknown error'));
        }
    } catch (err) {
        speechLoading.style.display = 'none';
        alert('Failed to analyze speech. Please try again.');
    }
}

function displaySpeechResult(data) {
    const emotionEmojis = {
        'angry': '😠', 'calm': '😌', 'fearful': '😨', 'happy': '😊', 'sad': '😢'
    };
    const emotionKey = data.emotion.toLowerCase();
    speechEmoji.textContent = emotionEmojis[emotionKey] || '🎙️';
    speechEmotionLabel.textContent = data.emotion;
    speechEmotionLabel.className = 'speech-emotion-label speech-emotion-' + emotionKey;
    speechGenderBadge.textContent = '👤 ' + data.gender;
    speechConfidenceBadge.textContent = data.confidence + '%';
    speechResult.style.display = 'block';
}

resetSpeechBtn.addEventListener('click', () => {
    resetSpeechUI();
});

// Convert any audio blob to WAV using Web Audio API
async function convertToWav(blob) {
    const arrayBuffer = await blob.arrayBuffer();
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100 });
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    audioCtx.close();

    const numChannels = 1; // mono
    const sampleRate = audioBuffer.sampleRate;
    const pcm = audioBuffer.getChannelData(0); // use channel 0
    const numSamples = pcm.length;

    const bufferLength = 44 + numSamples * 2;
    const buffer = new ArrayBuffer(bufferLength);
    const view = new DataView(buffer);

    function writeString(offset, str) {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, numSamples * 2, true);
    for (let i = 0; i < numSamples; i++) {
        const s = Math.max(-1, Math.min(1, pcm[i]));
        view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return new Blob([buffer], { type: 'audio/wav' });
}

function resetSpeechUI() {
    speechResult.style.display = 'none';
    speechLoading.style.display = 'none';
    selectedAudioFile = null;
    if (audioFileInput) audioFileInput.value = '';
    analyzeAudioBtn.disabled = true;
    if (audioUploadBox) audioUploadBox.querySelector('h3').textContent = 'Click to upload or drag and drop';
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    clearInterval(recordTimerInterval);
    startRecordBtn.style.display = 'inline-flex';
    stopRecordBtn.style.display = 'none';
    recordIndicator.style.display = 'none';
}

// Capture and analyze
captureBtn.addEventListener('click', async () => {
    // Set canvas dimensions to match video
    webcamCanvas.width = webcamVideo.videoWidth;
    webcamCanvas.height = webcamVideo.videoHeight;
    
    // Draw current video frame to canvas
    const ctx = webcamCanvas.getContext('2d');
    ctx.drawImage(webcamVideo, 0, 0);
    
    // Convert canvas to blob
    webcamCanvas.toBlob(async (blob) => {
        // Show loading
        loading.style.display = 'block';
        resultsSection.style.display = 'none';
        captureBtn.disabled = true;
        
        // Create form data
        const formData = new FormData();
        formData.append('file', blob, 'webcam-capture.jpg');
        
        try {
            const response = await fetch('/predict', {
                method: 'POST',
                body: formData
            });
            
            const data = await response.json();
            
            if (data.success) {
                displayResults(data);
            } else {
                alert('Error: ' + (data.error || 'Unknown error occurred'));
                loading.style.display = 'none';
                captureBtn.disabled = false;
            }
        } catch (error) {
            console.error('Error:', error);
            alert('Failed to analyze image. Please try again.');
            loading.style.display = 'none';
            captureBtn.disabled = false;
        }
        
        captureBtn.disabled = false;
    }, 'image/jpeg', 0.95);
});

