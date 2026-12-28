package avatar

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"io"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

const testUUID = "12345678-1234-4321-abcd-123456789abc"

func profile(texture string) string {
	value := fmt.Sprintf(`{"textures":{"SKIN":{"url":%q}}}`, texture)
	return fmt.Sprintf(`{"properties":[{"name":"textures","value":%q}]}`, base64.StdEncoding.EncodeToString([]byte(value)))
}

func response(status int, body io.Reader) *http.Response {
	return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(body)}
}

func TestPNGFetchCompositeAndShare(t *testing.T) {
	face := color.NRGBA{R: 40, G: 80, B: 160, A: 255}
	hat := color.NRGBA{R: 245, G: 20, B: 0, A: 255}
	skin := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	draw.Draw(skin, image.Rect(8, 8, 16, 16), image.NewUniform(face), image.Point{}, draw.Src)
	skin.SetNRGBA(40, 8, hat)
	skin.SetNRGBA(42, 8, color.NRGBA{R: 240, G: 80, B: 160, A: 128})

	var encoded bytes.Buffer
	if err := png.Encode(&encoded, skin); err != nil {
		t.Fatal(err)
	}
	s := New()
	var profiles, textures atomic.Int32
	s.client.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
		switch r.URL.String() {
		case profileURL + strings.ReplaceAll(testUUID, "-", ""):
			profiles.Add(1)
			return response(http.StatusOK, strings.NewReader(profile("http://textures.minecraft.net/texture/fixture"))), nil
		case "https://textures.minecraft.net/texture/fixture":
			textures.Add(1)
			return response(http.StatusOK, bytes.NewReader(encoded.Bytes())), nil
		default:
			return nil, fmt.Errorf("unexpected request to %s", r.URL)
		}
	})

	var group sync.WaitGroup
	for _, id := range []string{testUUID, strings.ToUpper(testUUID), strings.ReplaceAll(testUUID, "-", "")} {
		group.Add(1)
		go func(id string) {
			defer group.Done()
			data, err := s.PNG(context.Background(), id)
			if err != nil {
				t.Error(err)
				return
			}
			img, err := png.Decode(bytes.NewReader(data))
			if err != nil {
				t.Error(err)
				return
			}
			if img.Bounds() != image.Rect(0, 0, 8, 8) {
				t.Errorf("unexpected avatar bounds: %v", img.Bounds())
			}
			blended := color.NRGBA{R: 140, G: 80, B: 160, A: 255}
			for x, want := range []color.NRGBA{hat, face, blended} {
				if got := color.NRGBAModel.Convert(img.At(x, 0)); got != want {
					t.Errorf("pixel %d is %v, want %v", x, got, want)
				}
			}
		}(id)
	}
	group.Wait()
	if profiles.Load() != 1 || textures.Load() != 1 {
		t.Fatalf("expected one request per upstream, got %d profiles and %d skins", profiles.Load(), textures.Load())
	}
}

func TestPNGFailureAndNegativeCache(t *testing.T) {
	tests := []struct {
		name   string
		status int
		body   string
		want   error
	}{
		{"missing profile", http.StatusNoContent, "", ErrNoSkin},
		{"missing skin property", http.StatusOK, `{"properties":[]}`, ErrNoSkin},
		{"invalid profile", http.StatusOK, "broken", nil},
		{"foreign texture host", http.StatusOK, profile("https://example.org/texture/fixture"), nil},
		{"upstream throttled", http.StatusTooManyRequests, "", nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := New()
			var requests atomic.Int32
			s.client.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
				requests.Add(1)
				return response(tt.status, strings.NewReader(tt.body)), nil
			})
			if _, err := s.PNG(context.Background(), "Steve"); !errors.Is(err, ErrInvalidUUID) {
				t.Fatalf("invalid UUID: %v", err)
			}
			for i := 0; i < 2; i++ {
				_, err := s.PNG(context.Background(), testUUID)
				if err == nil || (tt.want != nil && !errors.Is(err, tt.want)) || (tt.want == nil && errors.Is(err, ErrNoSkin)) {
					t.Fatalf("unexpected error: %v", err)
				}
			}
			if requests.Load() != 1 {
				t.Fatalf("expected one upstream request, got %d", requests.Load())
			}
		})
	}
}
