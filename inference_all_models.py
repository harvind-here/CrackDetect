import os
import cv2
import torch
import torch.nn.functional as F
from torch.autograd import Variable
import torchvision.transforms as transforms
from unet.unet_transfer import UNet16, input_size
from PIL import Image
from utils import load_unet_vgg16 #, load_unet_resnet_101, load_unet_resnet_34
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import uvicorn
import asyncio
import base64
from typing import Optional

def evaluate_img(model, img, img_width, img_height, train_tfms):
    img_resized = cv2.resize(img, (input_size[0], input_size[1]), cv2.INTER_AREA)
    X = train_tfms(Image.fromarray(img_resized))
    X = Variable(X.unsqueeze(0))
    mask = model(X)
    mask = F.sigmoid(mask[0, 0]).data.cpu().numpy()
    mask_resized = cv2.resize(mask, (img_width, img_height), cv2.INTER_AREA)
    
    threshold = 0.1
    positive = (mask_resized > threshold).mean() > 0.01
    return mask_resized, positive

def process_image(model, img, threshold=0.2):
    channel_means = [0.485, 0.456, 0.406]
    channel_stds = [0.229, 0.224, 0.225]
    train_tfms = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize(channel_means, channel_stds)
    ])

    if len(img.shape) != 3:
        raise ValueError(f'Image has incorrect shape: {img.shape}')

    img = img[:,:,:3]
    img_height, img_width = img.shape[:2]

    prob_map, positive = evaluate_img(model, img, img_width, img_height, train_tfms)
    
    prob_map = (prob_map * 255).astype(np.uint8)
    colored_output = cv2.applyColorMap(prob_map, cv2.COLORMAP_JET)
    overlay = cv2.addWeighted(img, 0.7, colored_output, 0.3, 0)
    
    return overlay, positive

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"], 
)

model = None

@app.on_event("startup")
async def startup_event():
    global model
    model_path = "models/model_unet_vgg_16_best.pt"
    model = load_unet_vgg16(model_path)
    model.eval()

@app.get("/")
async def root():
    return {"message": "Crack Detection API is running"}

@app.post("/predict")
async def predict(file: UploadFile = File(...)):
    try:
        contents = await file.read()
        nparr = np.frombuffer(contents, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        result_img, positive = process_image(model, img)
        
        # Convert result to base64 for response
        _, buffer = cv2.imencode('.jpg', result_img)
        img_str = base64.b64encode(buffer).decode('utf-8')
        
        return JSONResponse({
            "status": "success",
            "result": img_str,
            "has_crack": str(positive)
        })
    except Exception as e:
        return JSONResponse({"status": "error", "message": str(e)})


if __name__ == '__main__':
    uvicorn.run(app, host="0.0.0.0", port=8000)
