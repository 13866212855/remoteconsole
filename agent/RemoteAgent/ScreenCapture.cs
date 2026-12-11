using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

namespace RemoteAgent;

/// <summary>桌面截图：GDI CopyFromScreen + JPEG 编码，可缩放降低带宽。</summary>
internal static class ScreenCapture
{
    static readonly object Sync = new();

    /// <summary>抓屏并编码为 JPEG 字节；maxWidth<=0 表示原始分辨率。</summary>
    public static byte[] CaptureJpeg(out int width, out int height, int maxWidth = 1280, long quality = 72L)
    {
        lock (Sync)
        {
            var bounds = System.Windows.Forms.SystemInformation.VirtualScreen;
            int w = Math.Max(1, bounds.Width);
            int h = Math.Max(1, bounds.Height);

            using var bitmap = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bitmap))
            {
                g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
            }

            Bitmap output = bitmap;
            if (maxWidth > 0 && w > maxWidth)
            {
                int nh = Math.Max(1, (int)Math.Round(h * (maxWidth / (double)w)));
                output = new Bitmap(maxWidth, nh, PixelFormat.Format32bppRgb);
                using var g2 = Graphics.FromImage(output);
                g2.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g2.DrawImage(bitmap, 0, 0, maxWidth, nh);
            }

            try
            {
                width = output.Width;
                height = output.Height;
                var codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                using var ep = new EncoderParameters(1);
                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
                using var ms = new MemoryStream();
                output.Save(ms, codec, ep);
                return ms.ToArray();
            }
            finally
            {
                if (!ReferenceEquals(output, bitmap)) output.Dispose();
            }
        }
    }
}
