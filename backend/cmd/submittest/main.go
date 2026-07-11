package main

import (
	"context"
	"encoding/json"
	"log"
	"os"

	dclient "github.com/noders-team/go-daml/pkg/client"
	"github.com/noders-team/go-daml/pkg/model"
)

func main() {
	pkg := "54e873213cdb93ca85f98cb8217fa99a48a7913f97a41416cf3434e64c35246a"
	op := os.Getenv("OP")
	alice := os.Getenv("ALICE")
	cnbv := os.Getenv("CNBV")

	cfg := dclient.NewConfig(dclient.WithAddress("localhost:6865"))
	cl := dclient.NewClient(cfg)
	ctx := context.Background()
	conn, err := cl.Connect(ctx)
	if err != nil {
		log.Fatalf("connect: %v", err)
	}
	defer cl.Close()

	db := dclient.NewDamlBindingClient(nil, conn)

	req := &model.SubmitAndWaitRequest{
		Commands: &model.Commands{
			CommandID:    "go-test-002",
			SubmissionID: "go-sub-002",
			ActAs:        []string{op},
			Commands: []*model.Command{
				{
					Command: model.CreateCommand{
						TemplateID: "#" + pkg + ":Solum.Main:InvestorOnboarding",
						Arguments: map[string]interface{}{
							"operator":     op,
							"investor":     alice,
							"regulator":    cnbv,
							"jurisdiction": "MX",
							"kycRef":       "kyc-alice-go-002",
						},
					},
				},
			},
		},
	}

	resp, err := db.CommandService.SubmitAndWait(ctx, req)
	if err != nil {
		log.Fatalf("submit: %v", err)
	}
	j, _ := json.MarshalIndent(resp, "", "  ")
	log.Printf("OK: %s", j)
}
