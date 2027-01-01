// Package handler is the Lambda entry logic, shared by cmd/lambda and cmd/local.
package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"

	"github.com/raiden/raiden/backend/internal/store"
)

// DB is the DynamoDB surface the handler uses.
type DB interface {
	DescribeTable(ctx context.Context, in *dynamodb.DescribeTableInput, opts ...func(*dynamodb.Options)) (*dynamodb.DescribeTableOutput, error)
}

// Handler routes API Gateway HTTP API (v2) events.
type Handler struct {
	DB DB
	// Auth turns on the sign-in endpoints. When nil they answer 404.
	Auth *AuthConfig
	// Store holds the repository partitions. The data routes need it and Auth; without either
	// they answer 404.
	Store store.Records
}

// Handle serves one request.
func (h *Handler) Handle(ctx context.Context, req events.APIGatewayV2HTTPRequest) (res events.APIGatewayV2HTTPResponse, err error) {
	start := time.Now()
	route := "unmatched"
	defer func() {
		slog.DebugContext(ctx, "request completed", "route", route, "request_id", req.RequestContext.RequestID,
			"status", res.StatusCode, "duration", time.Since(start))
	}()

	routeKey := req.RequestContext.HTTP.Method + " " + req.RawPath
	switch routeKey {
	case "GET /health":
		route = routeKey
		if _, err := h.DB.DescribeTable(ctx, &dynamodb.DescribeTableInput{TableName: aws.String(store.TableName())}); err != nil {
			slog.ErrorContext(ctx, "DynamoDB health check failed", "request_id", req.RequestContext.RequestID, "error_type", fmt.Sprintf("%T", err))
			return respond(http.StatusServiceUnavailable, map[string]string{"status": "db unavailable"}), nil
		}
		return respond(http.StatusOK, map[string]string{"status": "ok"}), nil
	case "POST /auth/exchange", "OPTIONS /auth/exchange":
		route = routeKey
		if h.Auth != nil {
			return h.exchange(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /auth/refresh", "OPTIONS /auth/refresh":
		route = routeKey
		if h.Auth != nil {
			return h.refresh(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/sync", "OPTIONS /grooming/sync":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingSync(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/records", "OPTIONS /grooming/records":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingRecords(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/switch", "OPTIONS /grooming/switch":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingSwitch(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/choice", "OPTIONS /grooming/choice":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingChoice(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/goal", "OPTIONS /grooming/goal":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingGoal(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/place", "OPTIONS /grooming/place":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingPlace(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/objective", "OPTIONS /grooming/objective":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingObjective(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/limit", "OPTIONS /grooming/limit":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingLimit(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/move", "OPTIONS /grooming/move":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingMove(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/order", "OPTIONS /grooming/order":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingOrder(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/sprint", "OPTIONS /grooming/sprint":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingSprint(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /grooming/milestone", "OPTIONS /grooming/milestone":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.groomingMilestone(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /features/graph", "OPTIONS /features/graph":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.featuresGraph(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /updates", "OPTIONS /updates":
		route = routeKey
		return h.saveUpdate(ctx, req), nil
	case "POST /updates/read", "OPTIONS /updates/read":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.readUpdates(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "POST /updates/history", "OPTIONS /updates/history":
		route = routeKey
		if h.Auth != nil && h.Store != nil {
			return h.readHistory(ctx, req), nil
		}
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	case "GET /updates/sign-in", "OPTIONS /updates/sign-in":
		route = routeKey
		return h.terminalSetup(req), nil
	default:
		return respond(http.StatusNotFound, map[string]string{"error": "not found"}), nil
	}
}

func respond(status int, body any) events.APIGatewayV2HTTPResponse {
	b, _ := json.Marshal(body)
	return events.APIGatewayV2HTTPResponse{
		StatusCode: status,
		Headers:    map[string]string{"content-type": "application/json"},
		Body:       string(b),
	}
}
