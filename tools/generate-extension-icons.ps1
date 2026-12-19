Add-Type -AssemblyName System.Drawing

Add-Type -ReferencedAssemblies ([System.Drawing.Bitmap].Assembly.Location) -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class ExtensionIconGenerator
{
    private static readonly int[] Sizes = { 16, 32, 48, 128 };

    public static void Generate(string projectRoot)
    {
        GenerateSet(projectRoot, "extension-telegram-unread", DrawTelegram);
        GenerateSet(projectRoot, "extension-login-clicker", DrawLogin);
        GenerateSet(projectRoot, "extension-google-first-result", DrawGoogle);
    }

    private static void GenerateSet(string root, string extension, Action<Graphics> draw)
    {
        string directory = Path.Combine(root, extension, "icons");
        Directory.CreateDirectory(directory);
        foreach (int size in Sizes)
        {
            using (Bitmap bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb))
            using (Graphics graphics = Graphics.FromImage(bitmap))
            {
                graphics.Clear(Color.Transparent);
                graphics.SmoothingMode = SmoothingMode.AntiAlias;
                graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                graphics.ScaleTransform(size / 128f, size / 128f);
                draw(graphics);
                bitmap.Save(Path.Combine(directory, "icon-" + size + ".png"), ImageFormat.Png);
            }
        }
    }

    private static void DrawTelegram(Graphics g)
    {
        using (Brush blue = new SolidBrush(Color.FromArgb(34, 158, 217)))
        using (Brush white = new SolidBrush(Color.White))
        using (Pen badgeOutline = new Pen(Color.White, 4f))
        using (Pen refresh = new Pen(Color.FromArgb(25, 82, 130), 4.5f))
        {
            g.FillEllipse(blue, 5, 5, 118, 118);
            g.FillPolygon(white, new[] {
                new PointF(24, 60), new PointF(105, 29), new PointF(84, 101),
                new PointF(62, 80), new PointF(48, 93), new PointF(50, 70)
            });
            using (Brush planeCutout = new SolidBrush(Color.FromArgb(34, 158, 217)))
                g.FillPolygon(planeCutout, new[] {
                    new PointF(51, 69), new PointF(91, 43), new PointF(63, 76)
                });

            g.FillEllipse(Brushes.White, 81, 80, 43, 43);
            g.DrawEllipse(badgeOutline, 81, 80, 43, 43);
            refresh.StartCap = LineCap.Round;
            refresh.EndCap = LineCap.Round;
            g.DrawArc(refresh, 90, 89, 25, 25, 35, 245);
            using (Brush refreshArrow = new SolidBrush(Color.FromArgb(25, 82, 130)))
                g.FillPolygon(refreshArrow, new[] {
                    new PointF(109, 88), new PointF(119, 90), new PointF(112, 98)
                });
        }
    }

    private static void DrawLogin(Graphics g)
    {
        using (Brush background = new SolidBrush(Color.FromArgb(34, 91, 155)))
        using (Brush doorFrame = new SolidBrush(Color.FromArgb(255, 190, 75)))
        using (Brush door = new SolidBrush(Color.FromArgb(138, 74, 38)))
        using (Brush doorFace = new SolidBrush(Color.FromArgb(255, 211, 125)))
        using (Brush globe = new SolidBrush(Color.FromArgb(239, 249, 255)))
        using (Pen globeOutline = new Pen(Color.FromArgb(31, 72, 112), 4f))
        using (Pen globeLines = new Pen(Color.FromArgb(51, 139, 188), 3f))
        {
            g.FillEllipse(background, 5, 5, 118, 118);
            g.FillRectangle(doorFrame, 66, 24, 39, 78);
            g.FillPolygon(door, new[] {
                new PointF(71, 30), new PointF(98, 36), new PointF(98, 91), new PointF(71, 97)
            });
            g.FillPolygon(doorFace, new[] {
                new PointF(70, 31), new PointF(89, 36), new PointF(89, 91), new PointF(70, 96)
            });
            g.FillEllipse(Brushes.White, 83, 61, 4, 4);

            g.FillEllipse(globe, 20, 34, 68, 68);
            g.DrawEllipse(globeOutline, 20, 34, 68, 68);
            g.DrawEllipse(globeLines, 38, 35, 32, 66);
            g.DrawArc(globeLines, 22, 49, 64, 34, 190, 160);
            g.DrawArc(globeLines, 22, 54, 64, 34, 10, 160);
            g.DrawLine(globeLines, 22, 68, 86, 68);
        }
    }

    private static void DrawGoogle(Graphics g)
    {
        using (Brush white = new SolidBrush(Color.White))
        using (Pen border = new Pen(Color.FromArgb(226, 232, 240), 2f))
        {
            g.FillEllipse(white, 5, 5, 118, 118);
            g.DrawEllipse(border, 5, 5, 118, 118);
        }

        RectangleF ring = new RectangleF(28, 27, 70, 70);
        DrawArc(g, ring, Color.FromArgb(66, 133, 244), 270, 90);
        DrawArc(g, ring, Color.FromArgb(234, 67, 53), 180, 90);
        DrawArc(g, ring, Color.FromArgb(251, 188, 5), 90, 90);
        DrawArc(g, ring, Color.FromArgb(52, 168, 83), 0, 90);
        using (Pen bar = new Pen(Color.FromArgb(66, 133, 244), 11f))
        {
            bar.StartCap = LineCap.Round;
            bar.EndCap = LineCap.Round;
            g.DrawLine(bar, 65, 63, 98, 63);
        }

        using (Brush badge = new SolidBrush(Color.FromArgb(52, 168, 83)))
        using (Pen badgeBorder = new Pen(Color.White, 4f))
        using (Pen arrow = new Pen(Color.White, 5f))
        {
            g.FillEllipse(badge, 81, 80, 42, 42);
            g.DrawEllipse(badgeBorder, 81, 80, 42, 42);
            arrow.StartCap = LineCap.Round;
            arrow.EndCap = LineCap.Round;
            g.DrawLine(arrow, 91, 111, 111, 91);
            g.DrawLine(arrow, 99, 91, 111, 91);
            g.DrawLine(arrow, 111, 91, 111, 103);
        }
    }

    private static void DrawArc(Graphics g, RectangleF bounds, Color color, float start, float sweep)
    {
        using (Pen pen = new Pen(color, 11f))
        {
            pen.StartCap = LineCap.Round;
            pen.EndCap = LineCap.Round;
            g.DrawArc(pen, bounds, start, sweep);
        }
    }
}
'@

[ExtensionIconGenerator]::Generate((Resolve-Path (Join-Path $PSScriptRoot "..")).Path)