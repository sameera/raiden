package store

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
)

// The newest-first read (epic #363, story #385, D7) asks for one prefix backwards and reads no
// further page once the caller has what it needs.
func TestQueryNewestReadsBackwardsAndStops(t *testing.T) {
	var asked []map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var in map[string]any
		_ = json.NewDecoder(r.Body).Decode(&in)
		asked = append(asked, in)
		sk := func(v string) map[string]any { return map[string]any{"sk": map[string]any{"S": v}} }
		out := map[string]any{"Items": []any{sk("update#I_1#c"), sk("update#I_1#b")}, "LastEvaluatedKey": sk("update#I_1#b")}
		if len(asked) > 1 {
			out = map[string]any{"Items": []any{sk("update#I_1#a")}}
		}
		w.Header().Set("content-type", "application/x-amz-json-1.0")
		_ = json.NewEncoder(w).Encode(out)
	}))
	defer srv.Close()
	d := Dynamo{Client: dynamodb.New(dynamodb.Options{Region: "eu-west-1", BaseEndpoint: aws.String(srv.URL),
		Credentials: credentials.NewStaticCredentialsProvider("id", "secret", "")})}

	read := func(stopAt string) []string {
		var got []string
		if err := d.QueryNewest(context.Background(), "updates#7", "update#I_1#", func(it Item) bool {
			got = append(got, it.SK)
			return it.SK != stopAt
		}); err != nil {
			t.Fatal(err)
		}
		return got
	}

	if got := read("update#I_1#c"); !reflect.DeepEqual(got, []string{"update#I_1#c"}) || len(asked) != 1 {
		t.Fatalf("got %v after %d requests", got, len(asked))
	}
	if asked[0]["ScanIndexForward"] != false || asked[0]["KeyConditionExpression"] != "pk = :pk AND begins_with(sk, :prefix)" {
		t.Fatalf("asked %v", asked[0])
	}
	asked = nil
	if got := read(""); len(got) != 3 || len(asked) != 2 || asked[1]["ExclusiveStartKey"] == nil {
		t.Fatalf("got %v after %d requests", got, len(asked))
	}
}
