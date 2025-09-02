import React, { useState, useEffect, useRef } from 'react';
import 'bootstrap/dist/css/bootstrap.css';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import './App.css';

function App() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [srcUrl, setSrcUrl] = useState();
  const [predUrl, setPredUrl] = useState();
  const [prediction, setPrediction] = useState('');
  const [loading, setLoading] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [error, setError] = useState(null);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const intervalId = useRef(null);

  useEffect(() => {
    const getDevices = async () => {
      try {
        let devices = await navigator.mediaDevices.enumerateDevices();
        let videoDevs = devices.filter(device => device.kind === 'videoinput');

        // If no labels, it means permission is not granted yet.
        if (videoDevs.length > 0 && videoDevs.every(device => !device.label)) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true });
          devices = await navigator.mediaDevices.enumerateDevices();
          videoDevs = devices.filter(device => device.kind === 'videoinput');
          // Stop the track immediately after getting permission and labels
          stream.getTracks().forEach(track => track.stop());
        }
        
        setVideoDevices(videoDevs);
        if (videoDevs.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(videoDevs[0].deviceId);
        }
      } catch (err) {
        console.error("Error getting devices:", err);
        setError("Could not get camera list. Please grant camera permission and refresh.");
      }
    };
    getDevices();
  }, []);

  const toggleFullScreen = () => {
    setIsFullScreen(!isFullScreen);
  };

  const changeHandler = (event) => {
    setSelectedFile(event.target.files[0]);
    if (event.target.files && event.target.files[0]) {
      setSrcUrl(URL.createObjectURL(event.target.files[0]));
      setPredUrl(null);
      setPrediction('');
    }
  };

  useEffect(() => {
    const handleFrameCapture = () => {
      if (videoRef.current && videoRef.current.readyState >= 2 && !videoRef.current.paused) {
        const canvas = document.createElement('canvas');
        canvas.width = videoRef.current.videoWidth;
        canvas.height = videoRef.current.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        
        setSrcUrl(canvas.toDataURL('image/png'));

        canvas.toBlob(blob => {
          const formData = new FormData();
          formData.append('file', blob, 'frame.jpg');
          
          setLoading(true);
          fetch(`http://${process.env.REACT_APP_API_HOST || '127.0.0.1'}:${process.env.REACT_APP_API_PORT || '8000'}/predict`, {
            method: 'POST',
            body: formData,
          })
          .then(response => {
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            return response.json();
          })
          .then(data => {
            if (data.status === 'error') throw new Error(data.message);
            setPrediction(data.has_crack === 'True' ? 'Positive' : 'Negative');
            setPredUrl("data:image/jpeg;base64," + data.result);
          })
          .catch(err => {
            console.error(err);
            setError(`Error: ${err.message}`);
          })
          .finally(() => setLoading(false));
        }, 'image/jpeg', 0.8);
      }
    };

        const startStream = async () => {
          try {
            if (!selectedDeviceId) {
              setError("No camera selected or available.");
              setLiveMode(false);
              return;
            }

            const constraints = { video: { deviceId: { exact: selectedDeviceId } } };
            
            console.log('Requesting camera with constraints:', constraints);
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            
            console.log('Camera access granted.');
            streamRef.current = stream;
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.play().catch(e => console.error("Video play failed:", e));
            }
            intervalId.current = setInterval(handleFrameCapture, 4000);
          } catch (err) {
            console.error("Error accessing camera:", err);
            setError(`Could not access camera: ${err.message}`);
            setLiveMode(false);
          }
        };

    if (liveMode) {
      startStream();
    } else {
      console.log('Cleaning up live mode...');
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      if (intervalId.current) {
        clearInterval(intervalId.current);
        intervalId.current = null;
      }
    }

    return () => {
      console.log('Component unmounting, cleaning up live mode...');
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      if (intervalId.current) {
        clearInterval(intervalId.current);
      }
    };
  }, [liveMode, selectedDeviceId]);

  const toggleLiveMode = () => {
    setLiveMode(!liveMode);
    setError(null);
    setSrcUrl(null);
    setPredUrl(null);
    setPrediction('');
  };

  const handleSubmit = event => {
    event.preventDefault();
    if (!selectedFile) {
      alert('Please select a file first');
      return;
    }
    
    setLoading(true);
    const formData = new FormData();
    formData.append('file', selectedFile);

    fetch(`http://${process.env.REACT_APP_API_HOST || '127.0.0.1'}:${process.env.REACT_APP_API_PORT || '8000'}/predict`, {
      method: 'POST',
      body: formData,
    })
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (data.status === 'error') {
        throw new Error(data.message);
      }
      setPrediction(data.has_crack === 'True' ? 'Positive' : 'Negative');
      setPredUrl("data:image/jpeg;base64," + data.result);
    })
    .catch((err) => {
      console.error(err);
      alert(`Error: ${err.message}`);
    })
    .finally(() => {
      setLoading(false);
    });
  };

  return (
    <div className="container-fluid mt-5">
      <div className={`main-view ${isFullScreen ? 'hidden' : ''}`}>
        <div className="row justify-content-center">
          <div className="col-md-10">
            <div className="card">
              <div className="card-header bg-primary text-white">
                <h2 className="text-center">Concrete Crack Detection</h2>
              </div>
              <div className="card-body">
                <div className="d-flex justify-content-center align-items-center mb-3">
                  <span style={{ marginRight: '10px', color: liveMode ? 'grey' : 'black' }}>OFF</span>
                  <Form.Check
                    type="switch"
                    id="live-mode-switch"
                    checked={liveMode}
                    onChange={toggleLiveMode}
                    style={{ transform: 'scale(1.5)' }}
                  />
                  <span style={{ marginLeft: '10px', color: liveMode ? 'black' : 'grey' }}>ON</span>
                </div>


                {error && (
                  <div className="alert alert-danger mt-4 text-center">
                    {error}
                  </div>
                )}

                {prediction && (
                  <div className="alert alert-info mt-4 text-center">
                    <h3>
                      Detection Result:
                      <span className={prediction === 'Positive' ? 'text-danger' : 'text-success'}>
                        {prediction}
                      </span>
                    </h3>
                    {prediction === 'Positive' ? (
                      <p>Cracks detected in the concrete structure</p>
                    ) : (
                      <p>No cracks detected - structure is sound</p>
                    )}
                  </div>
                )}

                <div className="video-conference-layout">
                  <div className="presentation-window">
                    {predUrl && (
                      <div className="text-center position-relative">
                        <img
                          src={predUrl}
                          className="img-fluid border rounded"
                          alt="Prediction"
                        />
                        <p className="mt-2"><strong>Crack Detection</strong></p>
                        <Button
                          variant="light"
                          onClick={toggleFullScreen}
                          className="fullscreen-button"
                        >
                          Expand
                        </Button>
                      </div>
                    )}
                  </div>
                  {liveMode ? (
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="camera-feed"
                    />
                  ) : (
                    srcUrl && (
                      <img
                        src={srcUrl}
                        className="camera-feed"
                        alt="Original"
                      />
                    )
                  )}
                </div>

                <Form onSubmit={handleSubmit} style={{ display: liveMode ? 'none' : 'block' }}>
                  <Form.Group className="mb-3">
                    <Form.Label>Select Concrete Image</Form.Label>
                    <Form.Control
                      type="file"
                      onChange={changeHandler}
                      accept=".jpeg, .png, .jpg"
                    />
                  </Form.Group>
                  <Button
                    variant="primary"
                    type="submit"
                    disabled={loading}
                  >
                    {loading ? 'Processing...' : 'Detect Cracks'}
                  </Button>
                </Form>

                <div className="camera-select-container">
                  {videoDevices.length > 0 && (
                    <Form.Group>
                      <Form.Label>Select Camera</Form.Label>
                      <Form.Select 
                        aria-label="Select camera"
                        value={selectedDeviceId}
                        onChange={e => setSelectedDeviceId(e.target.value)}
                        disabled={liveMode}
                      >
                        {videoDevices.map((device, index) => (
                          <option key={device.deviceId} value={device.deviceId}>
                            {device.label || `Camera ${index + 1}`}
                          </option>
                        ))}
                      </Form.Select>
                    </Form.Group>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isFullScreen && predUrl && (
        <div className="fullscreen-view">
          <img
            src={predUrl}
            alt="Prediction"
            onClick={toggleFullScreen}
          />
          <Button
            variant="light"
            onClick={toggleFullScreen}
            className="fullscreen-button"
          >
            Collapse
          </Button>
        </div>
      )}
    </div>
  );
}

export default App;
