FROM python:3.12-slim-bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gguf==0.19.0 numpy
RUN curl -fLsS --retry 3 https://github.com/ggml-org/llama.cpp/releases/download/b12858/llama-b12858-bin-ubuntu-x64.tar.gz -o llama.tgz && echo 'ad3157ecc1cc5be078d3b3928b425bd57dfea1b180e5788cc11bf3571aa9ece6  llama.tgz' | sha256sum -c - && tar xzf llama.tgz && rm llama.tgz
ENV LD_LIBRARY_PATH=/app/llama-b12858
COPY frozen/convert_aegis.py frozen/
RUN curl -fLsS --retry 3 https://huggingface.co/Alen-Thomas/adaption_aegis_refund_sft_69ab885dbd/resolve/d039642f0b457007937921ab21dc618e6818bfb6/adapter_model.safetensors -o adapter_model.safetensors && python frozen/convert_aegis.py && rm adapter_model.safetensors
RUN curl -fLsS --retry 3 https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf -o 4b.gguf && echo '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4  4b.gguf' | sha256sum -c -
COPY . .
USER 1000
EXPOSE 7860
CMD ["python","serve.py"]
