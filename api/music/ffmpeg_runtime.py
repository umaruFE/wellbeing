"""Use the same FFmpeg selection during deployment and song import."""
import os
import shutil
import subprocess
import sys


def supports_mp3(path):
    if not path:
        return False
    try:
        output = subprocess.check_output(
            [path, '-hide_banner', '-encoders'], stderr=subprocess.DEVNULL, timeout=8)
    except (OSError, subprocess.SubprocessError):
        return False
    return b'libmp3lame' in output.split()


def find_ffmpeg():
    override = os.environ.get('IMAGEIO_FFMPEG_EXE')
    if override:
        if supports_mp3(override):
            return override
        raise RuntimeError('IMAGEIO_FFMPEG_EXE 指向的 FFmpeg 不可用或缺少 libmp3lame。')
    system = shutil.which('ffmpeg')
    if supports_mp3(system):
        return system
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
        bundled = get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        bundled = None
    if supports_mp3(bundled):
        return bundled
    raise RuntimeError('未找到支持 libmp3lame 的 FFmpeg。')


if __name__ == '__main__':
    try:
        print('使用现有 FFmpeg:', find_ffmpeg())
    except RuntimeError as error:
        sys.exit(str(error))
