FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY index.html styles.css manifest.json sw.js ./
COPY js ./js
COPY assets ./assets
COPY backend/server.py ./backend/server.py
RUN useradd --create-home appuser
USER appuser
ENV PORT=8000
EXPOSE 8000
CMD ["python", "-u", "backend/server.py"]
